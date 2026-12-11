const { runAudit } = require('./lib/audit/engine');

runAudit('https://vexora-wine.vercel.app').then(result => {
  console.log(JSON.stringify({
    overallScore: result.overallScore,
    responseTimeMs: result.responseTimeMs,
    categories: result.categories.map(c => ({
      id: c.id,
      score: c.score,
      items: c.items.map(i => ({
        label: i.label,
        status: i.status,
        detail: i.detail ? i.detail.slice(0, 80) : ''
      }))
    })),
    fixes: result.fixes.map(f => f.title)
  }, null, 2));
}).catch(e => console.error('Audit error:', e));
