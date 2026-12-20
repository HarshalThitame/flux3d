"use client";

import { motion } from "framer-motion";
import type { AddressFieldErrors, AddressFields } from "@/lib/orders";

type AddressFormProps = {
  values: AddressFields;
  errors: AddressFieldErrors;
  onChange: (field: keyof AddressFields, value: string) => void;
};

function Field({
  label,
  id,
  value,
  error,
  required = false,
  placeholder,
  onChange,
}: {
  label: string;
  id: string;
  value: string;
  error?: string;
  required?: boolean;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const errorId = `${id}-error`;
  return (
    <label className="block" htmlFor={id}>
      <div className="mb-2 text-sm font-medium text-[#070b1d]">
        {label}
        {required ? <span className="ml-1 text-[#6d28d9]">*</span> : null}
      </div>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full rounded-[18px] border bg-[#FFFFFF] px-4 py-3 text-sm text-[#070b1d] outline-none transition ${
          error
            ? "border-red-400 ring-1 ring-red-400/30"
            : "border-[#6d28d9]/10 focus:border-[#6d28d9]/40"
        }`}
      />
      {error ? (
        <div
          id={errorId}
          className="mt-2 text-xs font-medium text-red-500"
          role="alert"
        >
          {error}
        </div>
      ) : null}
    </label>
  );
}

export default function AddressForm({
  values,
  errors,
  onChange,
}: AddressFormProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.18 }}
      className="rounded-[28px] border border-[#6d28d9]/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.96),rgba(255,255,255,0.92))] p-6 shadow-[0_18px_70px_rgba(0,0,0,0.28)]"
    >
      <div className="mb-5">
        <h2 className="font-[var(--font-syne)] text-2xl font-bold text-[#070b1d]">
          Delivery Address
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#6F7192]">
          Enter your address to check delivery availability and charges.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field
          id="fullName"
          label="Full Name"
          value={values.fullName}
          error={errors.fullName}
          required
          placeholder="Recipient name"
          onChange={(value) => onChange("fullName", value)}
        />
        <Field
          id="phone"
          label="Phone Number"
          value={values.phone}
          error={errors.phone}
          required
          placeholder="10-digit mobile number"
          onChange={(value) => onChange("phone", value)}
        />
        <div className="md:col-span-2">
          <Field
            id="addressLine1"
            label="Address Line 1"
            value={values.addressLine1}
            error={errors.addressLine1}
            required
            placeholder="House number, street, area"
            onChange={(value) => onChange("addressLine1", value)}
          />
        </div>
        <div className="md:col-span-2">
          <Field
            id="addressLine2"
            label="Address Line 2"
            value={values.addressLine2}
            error={errors.addressLine2}
            placeholder="Apartment, suite, floor"
            onChange={(value) => onChange("addressLine2", value)}
          />
        </div>
        <Field
          id="city"
          label="City"
          value={values.city}
          error={errors.city}
          required
          placeholder="City"
          onChange={(value) => onChange("city", value)}
        />
        <Field
          id="state"
          label="State"
          value={values.state}
          error={errors.state}
          required
          placeholder="State"
          onChange={(value) => onChange("state", value)}
        />
        <Field
          id="pincode"
          label="Pincode"
          value={values.pincode}
          error={errors.pincode}
          required
          placeholder="6-digit pincode"
          onChange={(value) => onChange("pincode", value)}
        />
        <Field
          id="landmark"
          label="Landmark"
          value={values.landmark}
          error={errors.landmark}
          placeholder="Nearby landmark"
          onChange={(value) => onChange("landmark", value)}
        />
      </div>
    </motion.section>
  );
}
