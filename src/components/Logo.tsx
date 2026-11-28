import { cx } from './ui';

const src = (file: string) => `${import.meta.env.BASE_URL}brand/logo/${file}.svg`;

/**
 * Logo de la charte (SVG d'origine, jamais recomposé). La variante claire ou sombre suit data-theme.
 * horizontal : 120 px de large minimum · monogram : 48 px minimum.
 */
export function Logo({ variant, className }: { variant: 'horizontal' | 'monogram'; className?: string }) {
  const name = variant === 'horizontal' ? 'logo-horizontal' : 'monogram';
  return (
    <span className={cx('inline-block', className)}>
      <img src={src(`${name}-color`)} alt="Another Trip Planner" className="block h-full w-auto dark:hidden" />
      <img src={src(`${name}-color-dark`)} alt="Another Trip Planner" className="hidden h-full w-auto dark:block" />
    </span>
  );
}
