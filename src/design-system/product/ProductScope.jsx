import './tokens.css';

/** Token boundary for product screens and embedded product examples. */
export default function ProductScope({ children, className = '' }) {
  return <div className={`product-system ${className}`} data-design-system="product">{children}</div>;
}
