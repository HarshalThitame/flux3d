import Navbar from "@/components/Navbar";
import FooterSection from "../landing/FooterSection";
import "../landing-luxury-unified.css";
import "../landing/printer-studio.css";
import "../landing/studio-sections.css";
import "./collection.css";

export default function StudioShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="public-shell studio-home studio-library">
      <Navbar transparent />
      {children}
      <div className="studio-sections">
        <FooterSection />
      </div>
    </div>
  );
}
