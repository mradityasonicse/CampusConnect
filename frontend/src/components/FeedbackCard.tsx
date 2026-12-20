"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, MessageSquareText } from "lucide-react";

const CATEGORIES = [
  "Navigation & Search",
  "Mobile Experience",
  "Accessibility",
  "Directory / Timetable Data",
  "Bug Report",
] as const;

export function FeedbackCard() {
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCopy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setError("Please share at least 10 characters so your feedback is actionable.");
      return;
    }
    setError(null);

    const payload = `[CampusConnect Feedback — ${category}]\nPage: /about\nDetails: ${trimmed}`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setError("Clipboard access was blocked. Please select and copy your message manually.");
    }
  }

  return (
    <section
      aria-labelledby="feedback-heading"
      className="editorial-card mt-8 rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="feedback-heading"
          className="flex items-center gap-2 font-serif text-2xl text-[#123527]"
        >
          <MessageSquareText className="h-5 w-5 text-[#2f6b53]" aria-hidden="true" />
          Share UX or Data Feedback
        </h2>
        <span className="rounded-full bg-[#e4ebdf] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#173f32]">
          No tracking cookies
        </span>
      </div>
      <p className="mt-2 text-sm text-[#35463c]">
        Found a confusing screen, mobile spacing issue, or incorrect slot? Draft
        a structured report below and copy it to share with your campus
        administrator. Nothing is stored on external servers.
      </p>

      <form onSubmit={handleCopy} className="mt-5 space-y-4" noValidate>
        <div>
          <label
            htmlFor="feedback-category"
            className="block text-xs font-medium uppercase tracking-wider text-[#5d6b61]"
          >
            Topic
          </label>
          <select
            id="feedback-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[#c9d6c8] bg-[#fffdf8] px-3.5 py-2.5 text-sm text-[#123527] sm:max-w-xs"
          >
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="feedback-message"
            className="block text-xs font-medium uppercase tracking-wider text-[#5d6b61]"
          >
            Feedback Details
          </label>
          <textarea
            id="feedback-message"
            rows={3}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Describe the page, what you tried, and how we can improve it..."
            aria-describedby="feedback-status"
            className="mt-1.5 w-full rounded-lg border border-[#c9d6c8] bg-[#fffdf8] px-3.5 py-2.5 text-sm text-[#123527]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="btn-press inline-flex items-center gap-2 rounded-full bg-[#173f32] px-5 py-2.5 text-sm font-medium text-[#faf8f1] hover:bg-[#0f2018]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Copied Report
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy Feedback Report
              </>
            )}
          </button>

          <p
            id="feedback-status"
            role="status"
            aria-live="polite"
            className={`text-xs ${
              error
                ? "text-[#b8432a]"
                : copied
                ? "text-[#173f32]"
                : "text-[#5d6b61]"
            }`}
          >
            {error
              ? error
              : copied
              ? "Structured report copied to your clipboard."
              : "Minimum 10 characters."}
          </p>
        </div>
      </form>
    </section>
  );
}
