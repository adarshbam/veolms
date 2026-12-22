import { ClockIcon as Clock } from "@phosphor-icons/react/Clock";
import { InfinityIcon } from "@phosphor-icons/react/Infinity";
import {
  describeEnrolmentAccess,
  type EnrolmentAccessTone,
} from "./overview/enrolmentDetails";

const toneClasses: Record<EnrolmentAccessTone, string> = {
  lifetime: "text-(--muted)",
  active: "text-(--muted)",
  ending: "font-semibold text-amber-700 dark:text-amber-400",
  ended: "font-semibold text-red-600 dark:text-red-400",
};

/** How long the learner still has the course, in the course page's words. */
export function CourseCardAccessLine({
  accessExpiresAt,
}: {
  accessExpiresAt: string | null;
}) {
  const { tone, value, remaining } = describeEnrolmentAccess(accessExpiresAt);
  const Icon = tone === "lifetime" ? InfinityIcon : Clock;
  return (
    <p
      className={`mb-2.5 flex items-center gap-1.5 text-[0.8125rem] leading-6 ${toneClasses[tone]}`}
    >
      <Icon className="shrink-0" size={15} aria-hidden="true" />
      <span className="min-w-0 truncate">
        {tone === "lifetime"
          ? "Lifetime access"
          : tone === "ended"
            ? `Access ended ${value}`
            : remaining}
      </span>
    </p>
  );
}
