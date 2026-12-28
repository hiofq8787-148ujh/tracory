import { project, step, record, uid } from './core.js'
// Fictional teaching example. Does not refer to a real person, repo, or study.
export function sample(t) {
  const design = t('选点与采样', 'Sampling'),
    clean = t('数据复核', 'Validation'),
    analysis = t('温差分析', 'Analysis')
  const p = project(
    t('树荫与街道温度', 'Shade and street temperature'),
    t(
      '虚构示例 · 同一时段，树荫下的路面比阳光下凉多少？',
      'Fictional study · How much cooler is pavement in the shade?'
    ),
    design
  )
  p.groups.push(clean, analysis)
  p.demo = true
  function add(title, group, kind, status, parents, summary, extra = {}) {
    const n = step(title, group, { kind, status, parents: parents.map(x => x.id), summary, ...extra })
    p.nodes.push(n)
    return n
  }
  const q = add(
    t('确定比较条件', 'Define a fair comparison'),
    design,
    'step',
    'done',
    [],
    t(
      '比较同一条街上两段同材质路面。',
      'Pair two sections of the same street surfaced with the same material.'
    ),
    { result: t('选取间距 12 m 的两处观测点。', 'Two locations 12 m apart.') }
  )
  const shade = add(
    t('记录树荫下的温度', 'Measure shaded pavement'),
    design,
    'experiment',
    'done',
    [q],
    t('午间每 5 分钟测一次，共 6 次。', 'Six readings, five minutes apart.'),
    {
      data: '12:00 = 26.0 °C\n12:05 = 26.4 °C\n12:10 = 26.2 °C\n12:15 = 26.5 °C\n12:20 = 26.9 °C\n12:25 = 27.0 °C'
    }
  )
  const sun = add(
    t('记录阳光下的温度', 'Measure sunlit pavement'),
    design,
    'experiment',
    'done',
    [q],
    t('按相同时刻和角度采样。', 'Use the same time and angle.'),
    {
      data: '12:00 = 31.0 °C\n12:05 = 31.9 °C\n12:10 = 32.1 °C\n12:15 = 32.6 °C\n12:20 = 33.1 °C\n12:25 = 33.5 °C'
    }
  )
  const pairs = add(
    t('核对两组采样时刻', 'Check time alignment'),
    clean,
    'note',
    'done',
    [shade, sun],
    t('6 对数据全部匹配，没有缺测。', 'All six pairs match. No readings are missing.')
  )
  const diff = add(
    t('计算每组温差', 'Compute paired differences'),
    analysis,
    'result',
    'doing',
    [pairs],
    t('阳光下减去树荫下，计算 6 对温差。', 'Subtract shaded from sunlit for all six pairs.'),
    {
      fav: true,
      result: t(
        '本组的平均温差约为 5.87 °C。还不能推断其他时段的温差。',
        'The mean difference is about 5.87 °C for this sample only.'
      ),
      body:
        t('同一时刻配对，以减少天气变化的影响。', 'Pair at each time to limit changes in weather.') +
        '\n\n$$\\overline{\\Delta T}=\\frac{1}{6}\\sum_{i=1}^{6}(T_{sun,i}-T_{shade,i})$$',
      data: '12:00 = 5.0 °C\n12:05 = 5.5 °C\n12:10 = 5.9 °C\n12:15 = 6.1 °C\n12:20 = 6.2 °C\n12:25 = 6.5 °C',
      next: t(
        '复核温度计误差，再换一天重复测量。',
        'Check thermometer error and repeat on a different day.'
      )
    }
  )
  const err = add(
    t('复核温度计误差', 'Review sensor error'),
    clean,
    'experiment',
    'check',
    [pairs],
    t('将两支温度计放在同一点交叉测量。', 'Test both sensors at one point.')
  )
  const report = add(
    t('写出结论与限制', 'Summarize limitations'),
    analysis,
    'note',
    'planned',
    [diff, err],
    t('说明样本范围，区分测量与推断。', 'State the sample limits and avoid extrapolation.'),
    {}
  )
  p.tasks.push({
    id: uid(),
    node: err.id,
    title: t('补一组温度计对照读数', 'Record a sensor comparison'),
    done: false,
    due: ''
  })
  p.view.node = diff.id
  p.view.group = analysis
  ;[
    [q, 0, 0],
    [shade, 1, 0],
    [sun, 0, 1],
    [pairs, 1, 1],
    [diff, 2, 1],
    [err, 1, 2],
    [report, 2, 2]
  ].forEach(([n, col, row]) => {
    p.view.positions[n.id] = { x: 28 + col * 300, y: 32 + row * 214 }
  })
  record(p, '已载入虚构示例，可随时删除', 'Opened a fictional example. You can delete it at any time.')
  return p
}
