import 'dotenv/config';

import { createClient } from 'redis';

/**
 * Показывает ленты из Redis: состояние и 100 карточек с порядковыми номерами.
 *
 *   npm run feed:show
 *
 * Лента появляется в Redis после первого запроса
 * GET /api/biochemical-indicators/feed (с cookie гостя или пользователя).
 */

async function run() {
  const client = createClient({
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  });

  await client.connect();

  try {
    const stateKeys = (await client.keys('biochemical:feed:*:state')).sort();

    if (stateKeys.length === 0) {
      console.log('Лент в Redis нет.');
      console.log(
        'Сначала запросите ленту: GET http://localhost:4000/api/biochemical-indicators/feed',
      );
      return;
    }

    console.log(`Лент в Redis: ${stateKeys.length}\n`);

    for (const stateKey of stateKeys) {
      const owner = stateKey
        .replace('biochemical:feed:', '')
        .replace(/:state$/, '');

      const state = await client.hGetAll(stateKey);
      const cardsKey = `biochemical:feed:${owner}:cards`;
      const ttl = await client.ttl(stateKey);
      const ids = await client.lRange(cardsKey, 0, -1);
      const uniqueIds = new Set(ids);

      console.log(`Владелец: ${owner}`);
      console.log(`  ключ состояния: ${stateKey}`);
      console.log(`  ключ карточек:  ${cardsKey}`);
      console.log(
        `  лента #${state.batch}, позиция ${Number(state.cursor) + 1} из ${state.total}`,
      );
      console.log(
        `  TTL: ${ttl} с, карточек: ${ids.length}, уникальных: ${uniqueIds.size}`,
      );
      console.log('  карточки (порядковый номер -> indicator_id):');

      const columns: string[] = ids.map(
        (id, index) => `${String(index + 1).padStart(3, ' ')}. ${id}`,
      );

      for (let row = 0; row < columns.length; row += 6) {
        console.log(`    ${columns.slice(row, row + 6).join('   ')}`);
      }

      console.log('');
    }
  } finally {
    await client.quit();
  }
}

run().catch((error) => {
  console.error('Ошибка чтения ленты из Redis:', error);
  process.exit(1);
});
