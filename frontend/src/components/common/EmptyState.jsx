export const EmptyState = ({ icon: Icon, image, imageAlt = '', title, description, action }) => (
  <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
    {image ? (
      <img
        src={image}
        alt={imageAlt}
        aria-hidden={imageAlt ? undefined : 'true'}
        loading="lazy"
        className="w-40 h-auto mb-3 select-none drop-shadow-xs"
      />
    ) : (
      Icon && <Icon size={40} className="mb-3" style={{ color: 'var(--text-tertiary)' }} />
    )}
    <h3 className="text-base font-medium mb-1" style={{ color: 'var(--text-primary)' }}>{title}</h3>
    {description && (
      <p className="text-sm mb-4 max-w-sm" style={{ color: 'var(--text-secondary)' }}>{description}</p>
    )}
    {action && action}
  </div>
);
