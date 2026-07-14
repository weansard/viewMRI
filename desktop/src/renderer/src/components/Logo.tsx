type Props = {
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

const sizeClass = {
  sm: 'text-lg',
  md: 'text-2xl',
  lg: 'text-3xl'
}

export function Logo({ className = '', size = 'md' }: Props) {
  return (
    <span
      className={`font-[family-name:var(--font-display)] tracking-tight text-white ${sizeClass[size]} ${className}`}
    >
      viewMRI
    </span>
  )
}
