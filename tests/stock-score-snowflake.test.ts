import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const BLOCK = readFileSync(
  join(process.cwd(), 'apps/web/src/components/stock-score-block.vue'),
  'utf8',
)
const SNOWFLAKE = readFileSync(
  join(process.cwd(), 'apps/web/src/components/stock-score-snowflake.vue'),
  'utf8',
)

describe('stock score snowflake', () => {
  it("is the score block's visual centrepiece with the aggregate as its caption", () => {
    expect(BLOCK).toContain('<StockScoreSnowflake v-if="_score" :score="_score" />')
    expect(SNOWFLAKE).toContain('data-testid="stock-score-snowflake"')
    expect(SNOWFLAKE).toContain('<figcaption')
    expect(SNOWFLAKE).toContain('t("stockScore.aggregate"')
  })

  it('uses the approved lilac treatment and labels every axis', () => {
    expect(SNOWFLAKE).toContain('fill: #a78bfa')
    expect(SNOWFLAKE).toContain('fill-opacity: 0.3')
    expect(SNOWFLAKE).toContain('stroke: #a78bfa')
    expect(SNOWFLAKE).toContain('stockScore.dimensions.${axis.dimension.key}')
  })
})
