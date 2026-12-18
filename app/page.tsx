import Catalog from "./catalog";
import { products } from "./products";

export default function Home() {
  return <Catalog products={products} />;
}

