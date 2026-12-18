const messages = [
  'Dezembro chegou. Que entre uma tarefa e outra também caiba um café com alguém querido.',
  'Tem coisa que funciona tão bem que ninguém percebe o trabalho que deu. Obrigado por cuidar desses detalhes.',
  'Que hoje você ouça um “deixa que eu te ajudo” na hora certa.',
  'Uma explicação sua pode ter virado a confiança de alguém que estava começando.',
  'Se o dia estiver corrido, respire um pouquinho. Uma coisa de cada vez.',
  'Que a sua volta para casa tenha uma boa notícia esperando por você.',
  'Lembra de quem te ensinou os primeiros passos aqui? Hoje você pode ser essa pessoa para alguém.',
  'Que o café esteja quentinho e a conversa seja daquelas que fazem perder a hora.',
  'Um abraço da Torre para quem chega cedo e deixa tudo pronto para o próximo turno.',
  'Mesmo num dia comum, a sua gentileza pode ser a melhor lembrança de alguém.',
  'Que você encontre tempo para ouvir aquela música que sempre te faz sorrir.',
  'Quando uma peça chega na hora certa, tem um pouco do seu cuidado ali. Obrigado.',
  'Tomara que hoje dê tempo de dizer a alguém da equipe o quanto essa pessoa faz falta quando não está.',
  'Tem dias em que terminar o básico já é uma conquista. Vá no seu ritmo.',
  'Que hoje você receba um pouco do cuidado que oferece aos outros.',
  'Aquela dúvida que você teve coragem de tirar pode ter ajudado a equipe inteira.',
  'Um brinde às pequenas vitórias que só quem estava lá sabe quanto valeram.',
  'Se o ano pesou, que hoje alguém divida um pouco desse peso com você.',
  'Que a próxima pausa venha com uma boa risada e gente querida por perto.',
  'Tem muito de você nas coisas que deram certo este ano. Guarde um pouco desse orgulho.',
  'Que sobre tempo para mandar um “lembrei de você” a quem está longe.',
  'Desejamos uma chegada tranquila em casa e uma noite de descanso de verdade.',
  'O melhor presente de hoje pode ser uma conversa sem olhar o relógio.',
  'Para quem está de plantão nesta véspera, vai um abraço especial da Torre. Que o carinho de casa chegue até aqui.',
  'Feliz Natal! Perto ou longe de casa, que você se sinta querido e tenha um lugar à mesa.',
  'Que as boas lembranças de ontem façam companhia a você hoje.',
  'Pense em algo que parecia difícil em janeiro e hoje você faz de olhos fechados. Olha o quanto você caminhou.',
  'Que você leve para o ano novo as amizades que deixaram o trabalho mais leve.',
  'Uma pausa para agradecer a quem ficou mais cinco minutinhos para ajudar um colega.',
  'Que os últimos dias do ano tragam espaço para descansar e fazer planos só seus.',
  'Obrigado por mais um ano juntos. Quando der meia-noite, que seu primeiro pensamento seja de esperança.',
  'Feliz Ano-Novo! Que este seja um ano de saúde, bons encontros e tempo para o que você ama.',
  'Todo começo merece um pouco de paciência. Inclusive o seu.',
  'Que o primeiro café com a equipe neste ano renda histórias boas.',
  'Um desejo para este ano inteiro: que você tenha com quem dividir as dúvidas e celebrar os acertos.',
  'Que você aprenda algo que sempre quis e encontre alguém com quem compartilhar.',
  'Hoje guardamos os enfeites. Que o carinho entre a gente continue o ano todo.'
];

export function holiday(date) {
  const month = date.getMonth();
  const day = date.getDate();
  const index = month === 11 ? day - 1 : month === 0 ? 30 + day : -1;
  if (!messages[index]) return null;
  const year = date.getFullYear() + (month === 11 ? 1 : 0);
  return {key: year + '-' + index, message: messages[index], newYear: index >= 25, year};
}
