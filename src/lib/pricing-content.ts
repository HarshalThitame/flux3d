export const workflowSteps = [
  "Upload your STL, STEP, OBJ, or reference files.",
  "Choose material, finish, quantity, and delivery priority.",
  "Receive a clear quote with print, finish, and shipping details.",
  "Approve the order and track production through dispatch.",
] as const;

export type PricingFaq = {
  question: string;
  answer: string;
};

export const pricingFaqs: PricingFaq[] = [
  {
    question: "How do I get a quote for my part?",
    answer: workflowSteps.join(" "),
  },
  {
    question: "Why is my quote higher than the material cost?",
    answer:
      "The weight calculator shows the base filament cost. Your quote also accounts for printer time, workshop costs, any finishing you choose and the minimum charge. Check delivery and applicable taxes before paying.",
  },
  {
    question: "Can two parts of the same weight cost different amounts?",
    answer:
      "Yes. A detailed surface may need finer layers and more printer time. Materials also have different hourly rates, even when the price per gram is the same.",
  },
  {
    question: "Can I save on a batch?",
    answer:
      "Enter your quantity in the quote tool to see eligible discounts. For repeat orders or corporate gifts, send us the design, quantity and deadline for a batch quote.",
  },
  {
    question: "Do these rates apply to the 3D Shop?",
    answer:
      "The calculator is for custom prints. Ready-made products have their own listed prices. Choose your options on the product page and check shipping at checkout.",
  },
];

export const pricingPageMeta = {
  title:
    "3D Printing Price List India — Live Material Rates & Transparent Quotes | Flux3D",
  description:
    "Live 3D printing prices in India: transparent material rates per gram (PLA, PETG, ABS, ASA, TPU, PLA+, Silk PLA), bulk discounts, machine time, and itemised quotes. No hidden charges, pan-India delivery, instant online quotes.",
} as const;
