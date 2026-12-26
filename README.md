# Financeiro · Gestão Pessoal

Sistema simples de gestão financeira pessoal mensal, em página única, sem servidor e sem build.

## Funcionalidades

- **Receitas**: lançamento do que entra (salário, vendas, etc.).
- **Despesas**: contas a pagar com vencimento, categoria e status pago/pendente.
- **Sobra**: receitas menos despesas do mês, em destaque no dashboard.
- **Dashboard mensal**: cards de totais, gráfico de despesas por categoria e comparativo dos últimos 6 meses (receitas × despesas × sobra).
- **Lançamentos**: formulário com repetição mensal (3, 6 ou 12 meses) para contas fixas, filtros por tipo, status e busca.
- **Relatórios**: fechamento por mês com sobra, pendências e percentual pago, gráfico de evolução da sobra e exportação em CSV.
- **Backup**: exportação e importação dos dados em JSON.

## Como usar

Abra o arquivo `index.html` diretamente no navegador, ou publique em qualquer hospedagem estática (GitHub Pages, Netlify etc.).

Os dados ficam salvos no `localStorage` do navegador utilizado. Faça backups periódicos pela aba **Backup**.

## Estrutura

```
index.html      página única da aplicação
css/styles.css  estilos
js/app.js       lógica (dados, cálculos, gráficos, exportações)
```

Gráficos via [Chart.js](https://www.chart.js/) carregado por CDN; sem internet, os gráficos são omitidos e o restante continua funcionando.
