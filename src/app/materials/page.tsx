import { Metadata } from "next";
export const revalidate = 300;

import MaterialsPageClient from "./MaterialsPageClient";

export const metadata: Metadata = {
  title: {
    absolute: "3D Printing Materials — PLA, PETG & Silk PLA | Flux3D",
  },
  description:
    "Choose from FDM filaments including PLA, PLA+, PETG and Silk PLA. Professional quality for every project.",
  alternates: {
    canonical: "/materials",
  },
};

export default function MaterialsPage() {
  return <MaterialsPageClient />;
}
