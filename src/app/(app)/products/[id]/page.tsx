import type { Metadata } from "next";

import { ProductDetailView } from "./product-detail-view";

export const metadata: Metadata = { title: "ملف المنتج" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetailView productId={id} />;
}
