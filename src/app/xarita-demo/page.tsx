import type { Metadata } from "next";
import MapDemo from "./map-demo";

export const metadata: Metadata = { title: "Xarita (sinov) · ECO SERVICE" };

export default function Page() {
  return <MapDemo />;
}
