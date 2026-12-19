import "@/app/print-journey.css";

export default function Loading() {
  return (
    <div className="print-journey min-h-screen">
      <div className="journey-loading" role="status">
        Loading delivery details…
      </div>
    </div>
  );
}
