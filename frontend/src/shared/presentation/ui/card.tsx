import type { HTMLAttributes } from 'react';
import { cn } from './cn';

/** Surface card: 1 px crisp border, layered soft shadow; lifts on hover and spring-presses when interactive. */
export function Card({ className, interactive = false, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      {...rest}
      className={cn(
        'sm-surface rounded-2xl border border-line bg-surface shadow-soft',
        interactive && 'press cursor-pointer hover:border-line-strong hover:shadow-lift',
        className
      )}
    />
  );
}
