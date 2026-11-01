import type { ApiLearningProgress } from '../learning.api'

export function ProgressOverview({ summary }: { summary: ApiLearningProgress['summary'] }) {
  const { studiedSigns, rememberedSigns, correctAnswers, incorrectAnswers } = summary
  const rememberedRatio = studiedSigns > 0 ? rememberedSigns / studiedSigns : 0
  const answers = correctAnswers + incorrectAnswers

  return (
    <section className="progress-overview" aria-labelledby="memory-overview-title">
      <h2 id="memory-overview-title">Mức độ ghi nhớ</h2>
      <figure className="progress-overview-chart">
        <svg viewBox="0 0 120 120" role="img" aria-label={`Đã nhớ ${rememberedSigns} trên ${studiedSigns} ký hiệu đã ôn`}>
          <circle cx="60" cy="60" r="50" fill="none" stroke="#e2ece9" strokeWidth="10" />
          <circle cx="60" cy="60" r="50" fill="none" stroke="#0c6b61" strokeWidth="10" pathLength="100"
            strokeDasharray={`${rememberedRatio * 100} 100`} transform="rotate(-90 60 60)" />
          <text x="60" y="59" textAnchor="middle" className="progress-overview-percent" aria-hidden="true">{Math.round(rememberedRatio * 100)}%</text>
          <text x="60" y="76" textAnchor="middle" className="progress-overview-label" aria-hidden="true">đã nhớ</text>
        </svg>
        <figcaption>{rememberedSigns.toLocaleString('vi-VN')} trên {studiedSigns.toLocaleString('vi-VN')} ký hiệu đã ôn</figcaption>
      </figure>
      <dl className="progress-overview-legend">
        <div><dt><span className="progress-legend-dot" aria-hidden="true" />Đã nhớ</dt><dd>{rememberedSigns.toLocaleString('vi-VN')}</dd></div>
        <div><dt><span className="progress-legend-dot progress-legend-dot--learning" aria-hidden="true" />Đang ôn</dt><dd>{(studiedSigns - rememberedSigns).toLocaleString('vi-VN')}</dd></div>
      </dl>
      <p className="progress-overview-note">Theo tự đánh giá ghi nhớ của bạn.</p>
      <p className="progress-overview-accuracy">{answers > 0
        ? <>Trả lời đúng <strong>{Math.round(correctAnswers / answers * 100)}%</strong> · {correctAnswers.toLocaleString('vi-VN')}/{answers.toLocaleString('vi-VN')} lượt</>
        : 'Chưa có lượt trả lời được ghi nhận.'}</p>
    </section>
  )
}
