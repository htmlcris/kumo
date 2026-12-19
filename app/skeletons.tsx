export function CatalogSkeleton() {
  return (
    <div className="skeleton" role="status" aria-label="Preparando el catálogo">
      <ul className="products catalog-skeleton" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i}>
            <span className="product-image" />
            <span className="product-text">
              <strong />
              <span />
              <b className="price" />
            </span>
            <span className="icon quick-add" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InventorySkeleton() {
  return (
    <div className="skeleton inventory" role="status" aria-label="Preparando el panel de control">
      <div className="inventory-placeholder" aria-hidden="true"><span /></div>
      <ul aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="inventory-row">
            <span className="product-image" />
            <span className="skeleton-lines"><span /><span /><span /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
