alter table public.custos_fixos add column data date,
  add column tipo text not null default 'custo_fixo' check (tipo in ('gasto_fixo','custo_fixo'));
alter table public.custos_fixos add column observacoes text, add column pagamentos jsonb;
alter table public.custos_variaveis add column observacoes text, add column pagamentos jsonb;
alter table public.gastos_pessoais add column observacoes text, add column pagamentos jsonb;
alter table public.compras add column pagamentos jsonb;
alter table public.caixa_diario add column conciliacao jsonb;
alter table public.receitas add column preco_venda numeric(12,2) check (preco_venda > 0);

create function public.pagamentos_validos(pagamentos jsonb, valor numeric)
returns boolean language sql immutable set search_path = '' as $$
  select case when pagamentos is null then true
    when jsonb_typeof(pagamentos) <> 'array' then false
    else coalesce((
      select count(*) > 0 and bool_and(coalesce(
        p->>'forma' in ('especie','pix','debito','credito','boleto','transferencia','outro')
        and jsonb_typeof(p->'valor') = 'number'
        and (p->>'valor')::numeric > 0
        and round((p->>'valor')::numeric, 2) = (p->>'valor')::numeric
        and jsonb_typeof(p->'pago') = 'boolean'
        and (not (p->>'pago')::boolean or coalesce(p->>'data_pagamento','') ~ '^\d{4}-\d{2}-\d{2}$')
        and ((p->>'pago')::boolean or coalesce(p->>'vencimento','') ~ '^\d{4}-\d{2}-\d{2}$')
        and (p->>'forma' <> 'outro' or length(trim(coalesce(p->>'origem',''))) > 0), false))
        and sum((p->>'valor')::numeric) = valor
      from jsonb_array_elements(pagamentos) as p
    ), false)
  end;
$$;

alter table public.custos_fixos add check (public.pagamentos_validos(pagamentos, valor)),
  add check (data is null or mes_referencia = to_char(data, 'YYYY-MM'));
alter table public.custos_variaveis add check (public.pagamentos_validos(pagamentos, valor));
alter table public.gastos_pessoais add check (public.pagamentos_validos(pagamentos, valor));

create function public.registrar_compra(p_id uuid, p_data date, p_fornecedor text, p_itens jsonb, p_pagamentos jsonb, p_editar boolean default false)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  total_compra numeric;
  tudo_pago boolean;
  vencimento date;
begin
  if p_data is null or coalesce(trim(p_fornecedor), '') = '' or
     jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Informe a data, o fornecedor e os itens da compra.';
  end if;

  if exists (select 1 from jsonb_to_recordset(p_itens) as i(produto text, quantidade numeric, valor_unitario numeric)
    where nullif(trim(produto), '') is null or quantidade is null or quantidade <= 0 or valor_unitario is null or valor_unitario < 0) then
    raise exception 'Confira o produto, a quantidade e o preço de cada item.';
  end if;

  select sum(round(round(quantidade,3) * round(valor_unitario,2),2)) into total_compra
    from jsonb_to_recordset(p_itens) as i(quantidade numeric, valor_unitario numeric);

  if p_pagamentos is null or not public.pagamentos_validos(p_pagamentos, total_compra) then
    raise exception 'Os pagamentos precisam somar o total da compra.';
  end if;

  select bool_and((p->>'pago')::boolean),
    min((p->>'vencimento')::date) filter (where not (p->>'pago')::boolean)
    into tudo_pago, vencimento from jsonb_array_elements(p_pagamentos) as p;

  if p_editar then
    update public.compras set data = p_data, fornecedor = trim(p_fornecedor),
      forma_pagamento = case when jsonb_array_length(p_pagamentos) = 1 then p_pagamentos->0->>'forma' else 'misto' end,
      data_vencimento = vencimento, pago = tudo_pago, pagamentos = p_pagamentos
      where id = p_id;
    if not found then raise exception 'Compra não encontrada.'; end if;
    delete from public.itens_compra where compra_id = p_id;
  else
  insert into public.compras(id, data, fornecedor, user_id, forma_pagamento, data_vencimento, pago, pagamentos)
    values (p_id, p_data, trim(p_fornecedor), auth.uid(),
      case when jsonb_array_length(p_pagamentos) = 1 then p_pagamentos->0->>'forma' else 'misto' end,
      vencimento, tudo_pago, p_pagamentos)
    on conflict (id) do nothing;

  end if;

  if p_editar or found then
    insert into public.itens_compra(compra_id, produto, quantidade, apresentacao, valor_unitario, total)
      select p_id, trim(produto), round(quantidade,3), apresentacao, round(valor_unitario,2),
        round(round(quantidade,3) * round(valor_unitario,2),2)
      from jsonb_to_recordset(p_itens) as i(produto text, quantidade numeric, apresentacao text, valor_unitario numeric);
  end if;
  return p_id;
end;
$$;

create function public.conferir_pagamentos_compra()
returns trigger language plpgsql set search_path = '' as $$
declare
  compra uuid;
  pagamentos_compra jsonb;
  total_compra numeric;
begin
  if tg_table_name = 'compras' then
    compra := new.id;
  elsif tg_op = 'DELETE' then
    compra := old.compra_id;
  else
    compra := new.compra_id;
    if tg_op = 'UPDATE' and new.compra_id is distinct from old.compra_id then
      raise exception 'O item não pode ser transferido para outra compra.';
    end if;
  end if;

  select pagamentos into pagamentos_compra from public.compras where id = compra for update;
  if pagamentos_compra is not null then
    select coalesce(sum(total),0) into total_compra from public.itens_compra where compra_id = compra;
    if not public.pagamentos_validos(pagamentos_compra, total_compra) then
      raise exception 'O total dos itens deve coincidir com o total dos pagamentos.';
    end if;
  end if;
  return null;
end;
$$;

create constraint trigger conferir_compra after insert or update on public.compras
  deferrable initially deferred for each row execute function public.conferir_pagamentos_compra();
create constraint trigger conferir_itens after insert or update or delete on public.itens_compra
  deferrable initially deferred for each row execute function public.conferir_pagamentos_compra();

revoke execute on function public.registrar_compra(uuid,date,text,jsonb,jsonb,boolean) from public, anon;
grant execute on function public.registrar_compra(uuid,date,text,jsonb,jsonb,boolean) to authenticated;

create function public.total_compras_periodo(p_inicio date, p_fim date)
returns numeric language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(i.total),0) from public.compras c join public.itens_compra i on i.compra_id = c.id
    where c.data between p_inicio and p_fim;
$$;
revoke execute on function public.total_compras_periodo(date,date) from public, anon;
grant execute on function public.total_compras_periodo(date,date) to authenticated;

create function public.baixar_pagamento_compra(p_id uuid, p_indice integer, p_data date)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  linhas jsonb;
  parcial jsonb;
  proximo date;
begin
  select pagamentos into linhas from public.compras where id = p_id for update;
  if not found then raise exception 'Compra não encontrada.'; end if;
  if linhas is null then
    update public.compras set pago = true where id = p_id;
    return;
  end if;
  parcial := linhas->p_indice;
  if p_indice is null or p_indice < 0 or parcial is null or p_data is null then
    raise exception 'Selecione o pagamento a confirmar.';
  end if;
  if (parcial->>'pago')::boolean then return; end if;
  linhas := jsonb_set(linhas, array[p_indice::text], parcial || jsonb_build_object('pago',true,'data_pagamento',p_data));
  select min((p->>'vencimento')::date) into proximo from jsonb_array_elements(linhas) as p
    where not (p->>'pago')::boolean;
  update public.compras set pagamentos = linhas, pago = proximo is null, data_vencimento = proximo where id = p_id;
end;
$$;
revoke execute on function public.baixar_pagamento_compra(uuid,integer,date) from public, anon;
grant execute on function public.baixar_pagamento_compra(uuid,integer,date) to authenticated;

create function public.pagamentos_do_dia(p_data date)
returns table (grupo text, forma text, valor numeric) language sql stable security invoker set search_path = '' as $$
  select g.grupo, p->>'forma', sum((p->>'valor')::numeric)
  from (
    select 'compras'::text as grupo, pagamentos from public.compras
    union all select 'fixos', pagamentos from public.custos_fixos
    union all select 'variaveis', pagamentos from public.custos_variaveis
    union all select 'pessoais', pagamentos from public.gastos_pessoais
  ) g cross join lateral jsonb_array_elements(g.pagamentos) as p
  where (p->>'pago')::boolean and p->>'data_pagamento' = p_data::text
  group by 1,2;
$$;
revoke execute on function public.pagamentos_do_dia(date) from public, anon;
grant execute on function public.pagamentos_do_dia(date) to authenticated;

create schema if not exists padaria_privado;
grant usage on schema padaria_privado to authenticated;
create function padaria_privado.e_proprietario()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = auth.uid() and perfil = 'proprietario');
$$;
revoke execute on function padaria_privado.e_proprietario() from public;
grant execute on function padaria_privado.e_proprietario() to authenticated;

-- The authenticated owner retains access. Employees have their own profile,
-- the product catalog for autocomplete, and their own production entries.
do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'vendas','compras','itens_compra','custos_fixos','custos_variaveis','gastos_pessoais',
    'estoque_minimo','metas','caixa_diario','encomendas','itens_encomenda','estoque_ingredientes',
    'historico_precos','receitas','ingredientes_receita','users','produtos','producao'
  ] loop
    execute format('alter table public.%I enable row level security', tabela);
    execute format('drop policy if exists "Acesso autenticado" on public.%I', tabela);
    execute format('create policy "Proprietario" on public.%I for all to authenticated using ((select padaria_privado.e_proprietario())) with check ((select padaria_privado.e_proprietario()))', tabela);
    execute format('revoke all on public.%I from anon', tabela);
  end loop;
end;
$$;
create policy "Perfil proprio" on public.users for select to authenticated using (id = (select auth.uid()));
create policy "Catalogo de produtos" on public.produtos for select to authenticated using (categoria in ('producao','ambos'));
create policy "Producao propria leitura" on public.producao for select to authenticated using (user_id = (select auth.uid()));
create policy "Producao propria registro" on public.producao for insert to authenticated with check (user_id = (select auth.uid()));

create function public.ultimo_preco_ingrediente(p_produto text, p_unidade text)
returns table (valor numeric, data_compra date) language sql stable security invoker set search_path = '' as $$
  select case
    when lower(i.apresentacao) = lower(p_unidade) then i.valor_unitario
    when lower(i.apresentacao) in ('kg','l') then i.valor_unitario / 1000
    else i.valor_unitario * 1000 end,
    c.data
  from public.itens_compra i join public.compras c on i.compra_id = c.id
  where lower(trim(i.produto)) = lower(trim(p_produto)) and i.valor_unitario > 0
    and (lower(i.apresentacao) = lower(p_unidade)
      or lower(i.apresentacao) in ('kg','g') and lower(p_unidade) in ('kg','g')
      or lower(i.apresentacao) in ('l','ml') and lower(p_unidade) in ('l','ml'))
  order by c.data desc, c.created_at desc, i.id desc limit 1;
$$;
revoke execute on function public.ultimo_preco_ingrediente(text,text) from public, anon;
grant execute on function public.ultimo_preco_ingrediente(text,text) to authenticated;

create function padaria_privado.estimar_descarte()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  custo numeric;
begin
  if tg_op = 'INSERT' and new.custo_estimado is null and coalesce(new.descartado,0) > 0 then
    select sum(i.quantidade * i.custo_unitario) / nullif(r.rendimento,0)
      into custo
      from public.receitas r join public.ingredientes_receita i on i.receita_id = r.id
      where lower(trim(r.nome)) = lower(trim(new.produto)) and lower(r.unidade_rendimento) = 'un'
      group by r.id,r.rendimento
      order by r.id limit 1;
    new.custo_estimado := round(coalesce(custo,0) * new.descartado,2);
  end if;
  new.custo_estimado := coalesce(new.custo_estimado,0);
  return new;
end;
$$;
revoke execute on function padaria_privado.estimar_descarte() from public;
create trigger estimar_descarte before insert on public.producao
  for each row execute function padaria_privado.estimar_descarte();
