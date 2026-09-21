import './SectionHeading.css'

interface SectionHeadingProps {
  eyebrow: string
  title: string
  description?: string
  align?: 'left' | 'center'
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
}: SectionHeadingProps) {
  return (
    <div
      className={`section-heading section-heading--${align}`}
    >
      <span className="section-heading__eyebrow">{eyebrow}</span>
      <h2>{title}</h2>

      {description && (
        <p className="section-heading__description">{description}</p>
      )}
    </div>
  )
}