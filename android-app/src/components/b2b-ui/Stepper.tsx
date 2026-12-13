import { Check } from "lucide-react";
import "./Stepper.css";
export function Stepper({
  labels,
  step,
  onBack,
}: {
  labels: string[];
  step: number;
  onBack: (index: number) => void;
}) {
  return (
    <nav aria-label="Các bước giao bài">
      <ol className="stepper">
        {labels.map((label, index) => (
          <li key={label} className={index <= step ? "step-current" : ""}>
            <button
              type="button"
              aria-current={index === step ? "step" : undefined}
              disabled={index >= step}
              onClick={() => onBack(index)}
            >
              <span>{index < step ? <Check size={16} aria-hidden="true" /> : index + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
