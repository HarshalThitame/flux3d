"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Plus,
  Pencil,
  Trash2,
  Beaker,
  ArrowLeft,
  X,
  Check,
  AlertTriangle,
} from "lucide-react";
import type { QuoteMaterial } from "@/lib/quote/types";

// Color name to hex mapping
const colorNameToHex = (input: string): string => {
  const colorMap: Record<string, string> = {
    red: "#EF4444",
    green: "#22C55E",
    blue: "#3B82F6",
    yellow: "#EAB308",
    orange: "#F97316",
    purple: "#A855F7",
    pink: "#EC4899",
    white: "#FFFFFF",
    black: "#000000",
    gray: "#6B7280",
    grey: "#6B7280",
    cyan: "#06B6D4",
    teal: "#14B8A6",
    lime: "#84CC16",
    indigo: "#6366F1",
    violet: "#8B5CF6",
    fuchsia: "#D946EF",
    rose: "#F43F5E",
    sky: "#0EA5E9",
    magenta: "#D946EF",
    brown: "#92400E",
    navy: "#1E3A5F",
    "dark blue": "#00008B",
    "light blue": "#ADD8E6",
    "light gray": "#D3D3D3",
    "light grey": "#D3D3D3",
    beige: "#F5F5DC",
    maroon: "#7F1D1D",
    olive: "#3F6212",
    coral: "#F97316",
    salmon: "#FB923C",
    gold: "#D4A017",
    silver: "#9CA3AF",
  };
  const trimmed = input.trim().toLowerCase();
  if (trimmed.startsWith("#") && /^#[0-9a-f]{3,8}$/i.test(trimmed))
    return trimmed;
  return colorMap[trimmed] || trimmed;
};

type AdminMaterialView = QuoteMaterial & {
  stock?: "Healthy" | "Low" | "Paused";
};

type AdminMaterialRow = {
  id: string;
  name: string;
  icon?: string | null;
  summary?: string | null;
  density: number | string;
  price_per_gram: number | string;
  machine_rate?: number | string | null;
  multiplier?: number | string | null;
  recommended_for?: string | null;
  properties?: Record<string, unknown> | null;
  colors?: unknown[];
  difficulty_factor?: number | string;
  key_properties?: string[] | null;
  best_for?: string[] | null;
  difficulty_level?: "Easy" | "Medium" | "Hard" | null;
  heat_resistance?: "Low" | "Medium" | "High" | null;
  strength_rating?: "Low" | "Medium" | "High" | null;
  finish_quality?: "Basic" | "Good" | "Excellent" | null;
  sample_photo?: string | null;
  stock?: "Healthy" | "Low" | "Paused" | null;
};

// Maps a snake_case admin API material row to the camelCase QuoteMaterial shape used by this page.
function mapAdminMaterial(row: AdminMaterialRow): AdminMaterialView {
  return {
    id: String(row.id),
    name: row.name,
    icon: row.icon ?? "🧩",
    summary: row.summary ?? "",
    density: Number(row.density ?? 0),
    pricePerGram: Number(row.price_per_gram ?? 0),
    machineRate: Number(row.machine_rate ?? 180),
    multiplier: Number(row.multiplier ?? 1),
    recommendedFor: row.recommended_for ?? "",
    properties: (row.properties ?? {}) as QuoteMaterial["properties"],
    colors: Array.isArray(row.colors)
      ? row.colors.map((c) => {
          if (typeof c === "string") return { name: c, hex: colorNameToHex(c) };
          if (c && typeof c === "object" && "name" in c) {
            const name = String(c.name);
            return {
              name,
              hex:
                "hex" in c && typeof c.hex === "string"
                  ? c.hex
                  : colorNameToHex(name),
            };
          }
          return { name: String(c) };
        })
      : [],
    difficultyFactor: Number(row.difficulty_factor ?? 1.1),
    keyProperties: row.key_properties ?? [],
    bestFor: row.best_for ?? [],
    difficultyLevel: row.difficulty_level ?? "Easy",
    heatResistance: row.heat_resistance ?? "Low",
    strengthRating: row.strength_rating ?? "Medium",
    finishQuality: row.finish_quality ?? "Good",
    samplePhoto: row.sample_photo ?? "",
    stock: row.stock ?? "Healthy",
  };
}

export default function AdminMaterialsPage() {
  const [materials, setMaterials] = useState<AdminMaterialView[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingMaterial, setEditingMaterial] =
    useState<AdminMaterialView | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [stock, setStock] = useState<"Healthy" | "Low" | "Paused">("Healthy");
  const [recommendedFor, setRecommendedFor] = useState<string[]>([""]);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const [formData, setFormData] = useState({
    name: "",
    icon: "🧩",
    summary: "",
    density: 1.24,
    pricePerGram: 0,
    machineRate: 180,
    multiplier: 1.0,
    difficultyFactor: 1.1,
    properties: {
      strength: "Medium",
      flexibility: "Low",
      tempResistance: "Low",
      difficulty: "Easy",
    },
    colors: ["#ffffff"],
    keyProperties: [] as string[],
    bestFor: [] as string[],
    difficultyLevel: "Easy" as "Easy" | "Medium" | "Hard",
    heatResistance: "Low" as "Low" | "Medium" | "High",
    strengthRating: "Medium" as "Low" | "Medium" | "High",
    finishQuality: "Good" as "Basic" | "Good" | "Excellent",
    samplePhoto: "",
  });

  useEffect(() => {
    fetchMaterials();
  }, []);

  async function fetchMaterials() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/materials");
      if (res.ok) {
        const data = await res.json();
        setMaterials((data.materials || []).map(mapAdminMaterial));
      }
    } catch {
      // Failed to fetch
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const payload = {
      name: formData.name,
      icon: formData.icon,
      summary: formData.summary,
      density: formData.density,
      pricePerGram: formData.pricePerGram,
      machineRate: formData.machineRate,
      multiplier: formData.multiplier,
      difficultyFactor: formData.difficultyFactor,
      recommendedFor: recommendedFor.filter(Boolean).join(", "),
      properties: formData.properties,
      colors: formData.colors,
      keyProperties: formData.keyProperties,
      bestFor: formData.bestFor,
      difficultyLevel: formData.difficultyLevel,
      heatResistance: formData.heatResistance,
      strengthRating: formData.strengthRating,
      finishQuality: formData.finishQuality,
      samplePhoto: formData.samplePhoto,
      stock,
    };

    try {
      if (editingMaterial) {
        const res = await fetch("/api/admin/materials", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, id: editingMaterial.id }),
        });
        if (res.ok) {
          setToast({
            type: "success",
            message: "Material updated successfully!",
          });
          setShowForm(false);
          setEditingMaterial(null);
          resetForm();
          fetchMaterials();
        } else {
          const result = await res.json();
          setToast({
            type: "error",
            message: result.error || "Failed to update material",
          });
        }
      } else {
        const res = await fetch("/api/admin/materials", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          setToast({
            type: "success",
            message: "Material created successfully!",
          });
          setShowForm(false);
          resetForm();
          fetchMaterials();
        } else {
          const result = await res.json();
          setToast({
            type: "error",
            message: result.error || "Failed to create material",
          });
        }
      }
    } catch {
      setToast({ type: "error", message: "Failed to save material" });
    }
  }

  async function handleDelete(id: string) {
    setDeleteConfirm(id);
  }

  async function confirmDelete() {
    if (!deleteConfirm) return;
    try {
      const res = await fetch(`/api/admin/materials?id=${deleteConfirm}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setToast({
          type: "success",
          message: "Material deleted successfully!",
        });
        setDeleteConfirm(null);
        fetchMaterials();
      } else {
        const result = await res.json();
        setToast({
          type: "error",
          message: result.error || "Failed to delete material",
        });
      }
    } catch {
      setToast({ type: "error", message: "Failed to delete material" });
    }
  }

  function handleEdit(material: AdminMaterialView) {
    setEditingMaterial(material);
    setStock(material.stock ?? "Healthy");
    setFormData({
      name: material.name,
      icon: material.icon,
      summary: material.summary,
      density: material.density,
      pricePerGram: material.pricePerGram,
      machineRate: material.machineRate,
      multiplier: material.multiplier,
      difficultyFactor: material.difficultyFactor,
      properties: material.properties,
      colors: (material.colors || []).map((c) =>
        typeof c === "string" ? c : c.name || "#ffffff",
      ),
      keyProperties: material.keyProperties || [],
      bestFor: material.bestFor || [],
      difficultyLevel: material.difficultyLevel || "Easy",
      heatResistance: material.heatResistance || "Low",
      strengthRating: material.strengthRating || "Medium",
      finishQuality: material.finishQuality || "Good",
      samplePhoto: material.samplePhoto || "",
    });
    setRecommendedFor(
      material.recommendedFor ? material.recommendedFor.split(", ") : [""],
    );
    setShowForm(true);
  }

  function resetForm() {
    setFormData({
      name: "",
      icon: "🧩",
      summary: "",
      density: 1.24,
      pricePerGram: 0,
      machineRate: 180,
      multiplier: 1.0,
      difficultyFactor: 1.1,
      properties: {
        strength: "Medium",
        flexibility: "Low",
        tempResistance: "Low",
        difficulty: "Easy",
      },
      colors: ["#ffffff"],
      keyProperties: [],
      bestFor: [],
      difficultyLevel: "Easy",
      heatResistance: "Low",
      strengthRating: "Medium",
      finishQuality: "Good",
      samplePhoto: "",
    });
    setRecommendedFor([""]);
    setStock("Healthy");
  }

  function addRecommendedFor() {
    setRecommendedFor([...recommendedFor, ""]);
  }

  function updateRecommendedFor(index: number, value: string) {
    const updated = [...recommendedFor];
    updated[index] = value;
    setRecommendedFor(updated);
  }

  function removeRecommendedFor(index: number) {
    setRecommendedFor(recommendedFor.filter((_, i) => i !== index));
  }

  return (
    <div className="min-h-screen bg-white text-[#E0E5EC]">
      <div className="px-4 py-8 md:px-8">
        <div className="mx-auto max-w-[1500px]">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8"
          >
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 text-sm text-[#6F7192] hover:text-[#0F1B3D] mb-4"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
            <div className="flex items-center justify-between">
              <div>
                <h1 className="font-[var(--font-syne)] text-3xl font-bold text-[#0F1B3D]">
                  <Beaker className="inline h-8 w-8 text-[#6d28d9] mr-2" />
                  Materials Management
                </h1>
                <p className="mt-2 text-sm text-[#6F7192]">
                  Manage printing materials, pricing, and properties
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingMaterial(null);
                  resetForm();
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#6d28d9] px-4 py-2.5 text-sm font-semibold text-[#0F1B3D] hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                Add Material
              </button>
            </div>
          </motion.div>

          {/* Form Modal */}
          {showForm && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm"
            >
              <motion.div
                initial={{ scale: 0.95, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className="mx-4 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6"
                data-lenis-prevent
              >
                <h2 className="mb-4 text-xl font-bold text-[#0F1B3D]">
                  {editingMaterial ? "Edit Material" : "Add New Material"}
                </h2>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Name
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) =>
                          setFormData({ ...formData, name: e.target.value })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Icon (Emoji)
                      </label>
                      <input
                        type="text"
                        value={formData.icon}
                        onChange={(e) =>
                          setFormData({ ...formData, icon: e.target.value })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Density (g/cm³)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={formData.density}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            density: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Price per Gram (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={formData.pricePerGram}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            pricePerGram: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Machine Rate (₹/hr)
                      </label>
                      <input
                        type="number"
                        value={formData.machineRate}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            machineRate: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Multiplier
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={formData.multiplier}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            multiplier: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Difficulty Factor (Sanding)
                      </label>
                      <select
                        value={formData.difficultyFactor}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            difficultyFactor: parseFloat(e.target.value),
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      >
                        <option value={1.1}>1.1X</option>
                        <option value={1.2}>1.2X</option>
                        <option value={1.3}>1.3X</option>
                        <option value={1.5}>1.5X</option>
                        <option value={10}>10X</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-sm text-[#6F7192]">
                      Summary
                    </label>
                    <textarea
                      value={formData.summary}
                      onChange={(e) =>
                        setFormData({ ...formData, summary: e.target.value })
                      }
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      rows={2}
                    />
                  </div>

                  {/* New Material Properties */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Key Properties (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={formData.keyProperties?.join(", ") || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            keyProperties: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="e.g., Biodegradable, Easy to print"
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Best For (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={formData.bestFor?.join(", ") || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            bestFor: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="e.g., Students, Architects, Hobbyists"
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Difficulty Level
                      </label>
                      <select
                        value={formData.difficultyLevel || "Easy"}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            difficultyLevel: e.target.value as
                              "Easy" | "Medium" | "Hard",
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      >
                        <option value="Easy">Easy</option>
                        <option value="Medium">Medium</option>
                        <option value="Hard">Hard</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Heat Resistance
                      </label>
                      <select
                        value={formData.heatResistance || "Low"}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            heatResistance: e.target.value as
                              "Low" | "Medium" | "High",
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Strength Rating
                      </label>
                      <select
                        value={formData.strengthRating || "Medium"}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            strengthRating: e.target.value as
                              "Low" | "Medium" | "High",
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Finish Quality
                      </label>
                      <select
                        value={formData.finishQuality || "Good"}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            finishQuality: e.target.value as
                              "Basic" | "Good" | "Excellent",
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      >
                        <option value="Basic">Basic</option>
                        <option value="Good">Good</option>
                        <option value="Excellent">Excellent</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-sm text-[#6F7192]">
                        Stock
                      </label>
                      <select
                        value={stock}
                        onChange={(e) =>
                          setStock(
                            e.target.value as "Healthy" | "Low" | "Paused",
                          )
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                      >
                        <option value="Healthy">Healthy</option>
                        <option value="Low">Low</option>
                        <option value="Paused">Paused</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm text-[#6F7192]">
                      Sample Photo URL
                    </label>
                    <input
                      type="text"
                      value={formData.samplePhoto || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          samplePhoto: e.target.value,
                        })
                      }
                      placeholder="https://... or upload below"
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                    />
                  </div>

                  {/* Colors */}
                  <div>
                    <label className="mb-1 block text-sm text-[#6F7192]">
                      Colors (comma-separated color names or hex codes)
                    </label>
                    <input
                      type="text"
                      value={formData.colors.join(", ")}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          colors: e.target.value
                            .split(",")
                            .map((c) => c.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="red, blue, green, #6d28d9"
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                    />
                  </div>

                  {/* Dynamic Recommended For */}
                  <div>
                    <label className="mb-1 block text-sm text-[#6F7192]">
                      Recommended For (multiple options)
                    </label>
                    {recommendedFor.map((item, index) => (
                      <div key={index} className="flex gap-2 mb-2">
                        <input
                          type="text"
                          value={item}
                          onChange={(e) =>
                            updateRecommendedFor(index, e.target.value)
                          }
                          placeholder="e.g., Concept models, Prototypes"
                          className="flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-[#0F1B3D] outline-none focus:border-[#6d28d9]/30"
                        />
                        {recommendedFor.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRecommendedFor(index)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-400 hover:bg-rose-400/20"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addRecommendedFor}
                      className="text-sm text-[#6d28d9] hover:text-[#a855f7]"
                    >
                      + Add another recommendation
                    </button>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button
                      type="submit"
                      className="flex-1 rounded-xl bg-[#6d28d9] py-2.5 text-sm font-semibold text-[#0F1B3D] hover:opacity-90"
                    >
                      {editingMaterial ? "Update" : "Create"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        setEditingMaterial(null);
                        resetForm();
                      }}
                      className="flex-1 rounded-xl border border-gray-200 bg-gray-50 py-2.5 text-sm font-medium text-[#0F1B3D] hover:bg-gray-200"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}

          {/* Materials List */}
          {loading ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-[#6F7192]">
              Loading materials...
            </div>
          ) : materials.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center">
              <Beaker className="mx-auto h-12 w-12 text-[#6F7192]" />
              <p className="mt-4 text-sm text-[#6F7192]">
                No materials yet. Add your first material!
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {materials.map((material, i) => (
                <motion.div
                  key={material.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="rounded-2xl border border-gray-200 bg-white p-5 hover:border-[#6d28d9]/30 transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">{material.icon}</span>
                        <h3 className="text-lg font-semibold text-[#0F1B3D]">
                          {material.name}
                        </h3>
                        {material.stock && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              material.stock === "Healthy"
                                ? "bg-emerald-50 text-emerald-600"
                                : material.stock === "Low"
                                  ? "bg-amber-50 text-amber-600"
                                  : "bg-rose-50 text-rose-500"
                            }`}
                          >
                            {material.stock}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-[#6F7192]">
                        {material.summary}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#6F7192]">
                        <span>₹{material.pricePerGram.toFixed(2)}/g</span>
                        <span>₹{material.machineRate}/hr</span>
                        <span>Density: {material.density} g/cm³</span>
                        <span>Multiplier: {material.multiplier}x</span>
                      </div>
                      {material.keyProperties &&
                        material.keyProperties.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {material.keyProperties.map((prop, idx) => (
                              <span
                                key={idx}
                                className="rounded-full bg-[#6d28d9]/10 px-2 py-1 text-xs text-[#6d28d9]"
                              >
                                {prop}
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleEdit(material)}
                        className="rounded-lg border border-[#7dd3fc]/20 bg-[#7dd3fc]/10 p-2 text-[#7dd3fc] hover:bg-[#7dd3fc]/20"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(material.id)}
                        className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-400 hover:bg-rose-400/20"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
          {/* Delete Confirmation Modal */}
          {deleteConfirm && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm"
            >
              <motion.div
                initial={{ scale: 0.95, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className="mx-4 w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50">
                  <Trash2 className="h-6 w-6 text-rose-400" />
                </div>
                <h3 className="text-lg font-semibold text-[#0F1B3D]">
                  Delete Material?
                </h3>
                <p className="mt-2 text-sm text-[#6F7192]">
                  This action cannot be undone. This will permanently delete the
                  material.
                </p>
                <div className="mt-6 flex gap-3">
                  <button
                    onClick={() => setDeleteConfirm(null)}
                    className="flex-1 rounded-xl border border-gray-200 bg-gray-50 py-2.5 text-sm font-medium text-[#0F1B3D] hover:bg-gray-200"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={confirmDelete}
                    className="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-semibold text-[#0F1B3D] hover:bg-rose-600"
                  >
                    Delete
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}

          {/* Toast Message */}
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`fixed top-4 right-4 z-50 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
                toast.type === "success"
                  ? "bg-emerald-500/90 text-[#0F1B3D]"
                  : "bg-rose-500/90 text-[#0F1B3D]"
              }`}
            >
              {toast.type === "success" ? (
                <Check className="h-4 w-4" />
              ) : (
                <AlertTriangle className="h-4 w-4" />
              )}
              {toast.message}
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
