import { serviceVerticals } from "@/lib/services-content";

const examples = {
  "spare-parts-prototypes": {
    label: "Parts & prototypes",
    title: "Spare parts & prototypes",
    image: "gear",
    alt: "Orange and black printed gears",
    point: [45, 48],
    trace: "M45 48 a6 10 20 1 0 12 4 a6 10 20 1 0 -12 -4",
    feature: "Shaft fit",
    copy: "Need a replacement gear, a mounting bracket or a case for your electronics? We build a test part layer by layer from plastic filament (FDM) so you can check the fit before ordering more.",
    prepare:
      "A drawing or photo with measurements. For a gear, include the shaft diameter and tooth count.",
  },
  "architecture-models": {
    label: "Architecture",
    title: "Architectural models",
    image: "villa",
    alt: "White scale model of a two-storey villa",
    point: [61, 46],
    trace: "M61 46 L95 48 L95 50 L61 48 L28 51 L28 49 Z",
    feature: "Balcony detail",
    copy: "Turn floor plans into a model clients can walk around. We choose a scale that keeps details like balconies and window frames visible, then print and assemble the sections.",
    prepare:
      "Plans or a CAD export, the display size or scale, and your presentation date.",
  },
  "student-projects": {
    label: "Student projects",
    title: "Student projects",
    image: "robot",
    alt: "Yellow printed parts on a tabletop robotic arm",
    point: [49, 59],
    trace: "M49 59 a6 9 0 1 0 -12 0 a6 9 0 1 0 12 0",
    feature: "Motor mount",
    copy: "Building a robot or a final-year demo? We help prepare your file and print the mounts, links or enclosures that hold your electronics in place.",
    prepare:
      "A sketch or model, component dimensions, your budget and submission date.",
  },
  "custom-products": {
    label: "Custom products",
    title: "Custom products & small batches",
    image: "vases",
    alt: "Three spiral vases in blue, yellow and ivory",
    point: [50, 60],
    trace: "M51 36 C57 57 30 65 52 92",
    feature: "Colour & texture",
    copy: "Make a one-off desk organiser, a multi-colour sign or a collection of matching décor. Check the colour and surface finish on a sample before committing to a batch.",
    prepare:
      "A reference image or model, dimensions, preferred colours and quantity.",
  },
  "medical-dental-models": {
    label: "Medical & dental",
    title: "Medical & dental models",
    image: "dental",
    alt: "A resin dental arch on a turquoise base",
    point: [58, 57],
    trace: "M17 20 C12 44 31 58 50 58 S89 43 83 20",
    feature: "Tooth contours",
    copy: "We use fine-detail resin to turn a digital model into a physical dental arch or anatomical model for teaching, demonstration and visual review.",
    prepare:
      "A de-identified 3D file, the required scale and which features need to be visible. Leave out patient information.",
  },
  "props-cosplay": {
    label: "Props & cosplay",
    title: "Props & cosplay",
    image: "helmet",
    alt: "A blue and orange display helmet with a black visor",
    point: [74, 46],
    trace: "M74 46 L69 57 L48 68 L44 81",
    feature: "Panel joints",
    copy: "Bring a costume or display piece to life. We split oversized props into manageable sections, plan the joins and prepare the surfaces for painting.",
    prepare:
      "Front and side references, target size, and whether the piece will be worn or displayed.",
  },
  "corporate-gifting": {
    label: "Corporate gifts",
    title: "Corporate gifts & awards",
    image: "award",
    alt: "Gold loop trophy on a black plinth",
    point: [50, 83],
    trace: "M50 83 H68 V90 H32 V83 Z",
    feature: "Logo placement",
    copy: "Create an award for each team member or a branded desk gift for an event. We plan where names and logos will go and check the finish across the run.",
    prepare:
      "Your logo, personalisation details, quantity, delivery PIN code and event date.",
  },
};

export const projects = serviceVerticals.map(({ slug }) => ({
  slug,
  ...examples[slug as keyof typeof examples],
}));
