import Image from "next/image";
import clsx from "clsx";

/**
 * شعار المحل. يُعرض دائمًا داخل مربع بنسبة ١:١ للحفاظ على نسب الشعار
 * ومنع أي تشويه مهما كان الحجم المطلوب.
 */
export function Logo({
  size = 48,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <span
      className={clsx("relative inline-block shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <Image
        src="/brand/logo.png"
        alt="شعار مركز 2M لصيانة جميع أنواع الشاشات"
        width={size}
        height={size}
        priority={priority}
        sizes={`${size}px`}
        className="size-full object-contain"
      />
    </span>
  );
}
