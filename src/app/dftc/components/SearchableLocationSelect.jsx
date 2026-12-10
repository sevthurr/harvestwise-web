import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";

/**
 * Compact, accessible, single-select searchable combobox for Other Sources locations.
 * Renders its popover via a portal so table/card overflow wrappers never clip it.
 */
export function SearchableLocationSelect({
  id,
  value = "",
  options = [],
  disabled = false,
  isOpen = false,
  onOpenChange,
  onChange,
  onRequestAddLocation,
  error = "",
  placeholder = "Select location",
  searchPlaceholder = "Search location...",
  ariaLabel = "Other Sources location",
  className = "",
  triggerClassName = "",
}) {
  const listboxId = useId();
  const [search, setSearch] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState(null);

  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const searchInputRef = useRef(null);

  const sortedOptions = useMemo(
    () => [...options].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    [options]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedOptions;
    return sortedOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [sortedOptions, search]);

  // Total navigable items: filteredOptions + "+ Add Location" action at bottom
  const addActionIndex = filteredOptions.length;

  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setHighlightedIndex(-1);
      return;
    }
    const selectedIdx = filteredOptions.findIndex((opt) => opt === value);
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : filteredOptions.length > 0 ? 0 : addActionIndex);
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(filteredOptions.length > 0 ? 0 : addActionIndex);
  }, [search, filteredOptions.length, addActionIndex, isOpen]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 232), vw - margin * 2);
    let left = rect.right - width;
    if (left < margin) left = Math.max(margin, rect.left);
    if (left + width > vw - margin) left = Math.max(margin, vw - margin - width);

    const estimatedHeight = 290;
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;

    setCoords({
      left,
      width,
      top: openUpward ? undefined : Math.min(rect.bottom + 4, vh - margin),
      bottom: openUpward ? Math.max(margin, vh - rect.top + 4) : undefined,
      maxHeight: Math.max(160, Math.min(estimatedHeight, openUpward ? spaceAbove - 8 : spaceBelow - 8)),
    });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(e) {
      const target = e.target;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        onOpenChange?.(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [isOpen, onOpenChange]);

  const closeAndFocusTrigger = () => {
    onOpenChange?.(false);
    setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const handleSelectOption = (opt) => {
    onChange?.(opt);
    closeAndFocusTrigger();
  };

  const handleTriggerAdd = () => {
    const prefill = search.trim();
    onOpenChange?.(false);
    onRequestAddLocation?.(prefill);
  };

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        if (!disabled) {
          e.preventDefault();
          onOpenChange?.(true);
        }
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      closeAndFocusTrigger();
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < addActionIndex ? prev + 1 : 0));
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : addActionIndex));
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        handleSelectOption(filteredOptions[highlightedIndex]);
      } else if (highlightedIndex === addActionIndex) {
        handleTriggerAdd();
      }
    }
  };

  const popoverNode = isOpen ? (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Select source location"
      onKeyDown={handleKeyDown}
      style={
        coords
          ? {
              position: "fixed",
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              zIndex: 70,
            }
          : {
              position: "fixed",
              left: "8px",
              top: "8px",
              width: "240px",
              zIndex: 70,
            }
      }
      className="bg-white rounded-xl border border-[var(--hw-neutral-200)] shadow-xl overflow-hidden"
    >
      <div className="p-2 border-b border-[var(--hw-neutral-100)] flex items-center gap-1.5 bg-[var(--hw-neutral-50)]">
        <Search className="w-3.5 h-3.5 text-[var(--hw-neutral-400)] shrink-0" />
        <input
          ref={searchInputRef}
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="w-full min-w-0 bg-transparent text-[12px] text-[var(--hw-neutral-900)] placeholder-[var(--hw-neutral-400)] focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Clear location search"
            className="p-0.5 text-[var(--hw-neutral-400)] hover:text-[var(--hw-neutral-600)] cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <div
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        className="max-h-48 overflow-y-auto py-1"
      >
        {filteredOptions.length === 0 ? (
          <div className="px-3 py-2.5 text-center text-[12px] text-[var(--hw-neutral-500)]">
            No matching locations found
          </div>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = opt === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => handleSelectOption(opt)}
                className={`w-full px-3 py-2 text-left text-[12.5px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[var(--hw-green-50)] font-semibold text-[var(--hw-green-800)]"
                    : isHighlighted
                    ? "bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-900)]"
                    : "text-[var(--hw-neutral-800)] hover:bg-[var(--hw-neutral-50)]"
                }`}
              >
                <span className="break-words">{opt}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[var(--hw-green-700)] shrink-0" />}
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-[var(--hw-neutral-100)] p-1 bg-[var(--hw-neutral-50)]">
        <button
          type="button"
          onMouseEnter={() => setHighlightedIndex(addActionIndex)}
          onClick={handleTriggerAdd}
          className={`w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-semibold flex items-center gap-1.5 text-[var(--hw-green-700)] hover:bg-[var(--hw-green-50)] transition-colors cursor-pointer ${
            highlightedIndex === addActionIndex ? "bg-[var(--hw-green-50)]" : ""
          }`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>+ Add Location</span>
        </button>
      </div>
    </div>
  ) : null;

  return (
    <div className={`min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        title={value || placeholder}
        onClick={() => {
          if (disabled) return;
          onOpenChange?.(!isOpen);
        }}
        onKeyDown={handleKeyDown}
        className={`w-full min-w-0 px-2 py-1.5 rounded-lg border text-left text-[12px] flex items-center justify-between gap-1 transition-colors ${
          disabled
            ? "bg-[var(--hw-neutral-100)] border-[var(--hw-neutral-200)] text-[var(--hw-neutral-400)] cursor-not-allowed"
            : error
            ? "bg-white border-red-400 text-[var(--hw-neutral-900)] hover:border-red-500 focus:outline-none focus:border-red-500 cursor-pointer"
            : "bg-white border-[var(--hw-neutral-200)] text-[var(--hw-neutral-900)] hover:border-[var(--hw-neutral-300)] focus:outline-none focus:border-[var(--hw-green-700)] cursor-pointer"
        } ${triggerClassName}`}
      >
        <span className={`truncate ${value ? "font-medium text-[var(--hw-neutral-900)]" : "text-[var(--hw-neutral-400)]"}`}>
          {value || placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[var(--hw-neutral-500)] transition-transform duration-150 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {error && (
        <p role="alert" className="mt-1 text-[11px] text-red-600 leading-tight">
          {error}
        </p>
      )}

      {typeof document !== "undefined" && popoverNode
        ? createPortal(popoverNode, document.body)
        : popoverNode}
    </div>
  );
}
