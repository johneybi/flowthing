import ProductScope from '../../design-system/product/ProductScope.jsx';

/** Website owns placement; product owns controls within this boundary. */
export default function ProductPreview({ children }) {
  return <ProductScope>{children}</ProductScope>;
}
