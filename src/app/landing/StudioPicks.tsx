import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import styles from "./StudioPicks.module.css";

const picks = [
  {
    name: "Geometric Planters",
    image: "modern-geometric",
    slug: "modern-geometric-3d-printed-planter-pots-designer-indoor-flower-pots-for-home-office",
  },
  {
    name: "Liora Vortex",
    image: "liora-vortex",
    slug: "liora-vortex-3d-printed-sculptural-flower-table-lamp-organic-modern-statement-light",
  },
  {
    name: "Antler Jewellery Stand",
    image: "deer-antler",
    slug: "deer-antler-jewelry-holder-with-tray-luxury-necklace-key-organizer-stand-for-vanity-and-entryway-decor",
  },
];

export default function StudioPicks() {
  return (
    <section className={styles.panel} aria-labelledby="studio-picks">
      <header>
        <div>
          <span>Flux3D &nbsp; / &nbsp; 3D Shop</span>
          <h2 id="studio-picks">Studio picks</h2>
        </div>
        <Link href="/3d-shop" prefetch={false}>
          Visit Shop <ArrowUpRight size={19} aria-hidden />
        </Link>
      </header>
      <div className={styles.gallery}>
        {picks.map(({ slug, image, name }, index) => (
          <Link key={slug} href={`/3d-shop/product/${slug}`} prefetch={false}>
            <Image
              src={`/studio/${image}.webp`}
              alt=""
              width={900}
              height={1100}
              unoptimized
            />
            <span>0{index + 1} / 03</span>
            <strong>
              {name}
              <ArrowUpRight aria-hidden />
            </strong>
          </Link>
        ))}
      </div>
    </section>
  );
}
