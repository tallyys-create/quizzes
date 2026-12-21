# AllanWoodTV · Quizzes

Portal independente de quizzes, separado das tiers e do Melhores do Ano. Repositório `tallyys-create/quizzes`, branch `main`. Site estático em `public/`; `npx wrangler deploy` publica apenas este projeto.

- Aberturas: 42 rodadas, catálogo próprio (`catalogo-series.json`).
- Parte do Corpo: 17 rodadas ativas, oito opções; questão 6 desativada pois a foto de resposta da Cassandra está duplicada com a nº 13. Aguardando correção. O recorte nº 6 foi preservado, e a resposta duplicada não foi publicada.
- Imagens originais das quatro primeiras questões em PNG, as novas em WebP para reduzir tempo de carregamento.

- Acerte o Filme pelo Frame: 21 filmes, 63 frames e dicas do Drive, três dificuldades, catálogo de filmes das tiers (148 registros), sugestões e aliases, cartão de resultado.
- Efeitos sonoros originais compartilhados pelos três quizzes, sintetizados localmente pelo Web Audio; preferência de som persistida.

- Alternativas do nível Fácil: catálogo completo de 148 filmes, capas otimizadas e seleção por gêneros e franquias; no mínimo quatro alternativas que não são perguntas. Tipografia adaptativa nos três quizzes.

- Quiz de filmes progressivo: cada rodada começa com frame difícil (100 pts), libera frame médio e dica (70 pts), depois frame fácil e 10 capas (50 pts). Navegação entre os frames liberados e placar ponderado.
