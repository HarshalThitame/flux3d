import Link from "next/link";
import { ArrowUpRight, MessageCircle } from "lucide-react";
import s from "./services.module.css";

export default function BottomCTA({
  whatsappNumber,
}: {
  whatsappNumber: string;
}) {
  return (
    <section className={s.start}>
      <h2>Start a project.</h2>
      <p>Upload your model for a quote or send a sketch on WhatsApp.</p>
      <div className={s.actions}>
        <Link className={s.button} href="/instant-quote">
          Upload a file <ArrowUpRight size={18} />
        </Link>
        <a
          href={"https://wa.me/" + whatsappNumber}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={18} /> WhatsApp
        </a>
      </div>
    </section>
  );
}
