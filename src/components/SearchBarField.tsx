import { CornerDownLeft, Search, X } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export interface SearchSuggestion {
  id: string;
  title: string;
  subtitle?: string;
  meta?: string;
  metaTone?: 'default' | 'amber' | 'red' | 'emerald';
  actionLabel?: string;
}

interface SearchBarFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  size?: 'lg' | 'xl';
  dataBarcodeInput?: boolean;
  resultCount?: number;
  suggestions?: SearchSuggestion[];
  onSelectSuggestion?: (suggestion: SearchSuggestion) => void;
  onEnterSubmit?: (query: string) => void;
  /** When true, Enter calls onEnterSubmit first unless user moved highlight via arrows */
  enterPrefersSubmit?: boolean;
  onClear?: () => void;
  suggestionHeading?: string;
  emptySuggestionText?: string;
  className?: string;
  disableDropdown?: boolean;
}

export const SearchBarField = forwardRef<HTMLInputElement, SearchBarFieldProps>(
  function SearchBarField(
    {
      id,
      value,
      onChange,
      placeholder,
      ariaLabel,
      size = 'lg',
      dataBarcodeInput = false,
      resultCount,
      suggestions = [],
      onSelectSuggestion,
      onEnterSubmit,
      enterPrefersSubmit = false,
      onClear,
      suggestionHeading = 'Melhores opções',
      emptySuggestionText,
      className = '',
      disableDropdown = false,
    },
    forwardedRef
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [userNavigated, setUserNavigated] = useState(false);

    useImperativeHandle(forwardedRef, () => inputRef.current as HTMLInputElement);

    const hasQuery = value.trim().length > 0;
    const showDropdown =
      !disableDropdown &&
      isOpen &&
      hasQuery &&
      (suggestions.length > 0 || Boolean(emptySuggestionText));

    useEffect(() => {
      setActiveIndex(0);
      setUserNavigated(false);
    }, [value]);

    useEffect(() => {
      const handlePointerDown = (event: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(event.target as Node)
        ) {
          setIsOpen(false);
        }
      };
      document.addEventListener('mousedown', handlePointerDown);
      return () => document.removeEventListener('mousedown', handlePointerDown);
    }, []);

    const handleClear = () => {
      onChange('');
      onClear?.();
      setActiveIndex(0);
      setUserNavigated(false);
      setIsOpen(false);
      inputRef.current?.focus();
    };

    const handlePickSuggestion = (suggestion: SearchSuggestion) => {
      onSelectSuggestion?.(suggestion);
      setIsOpen(false);
      setUserNavigated(false);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        if (suggestions.length === 0) return;
        e.preventDefault();
        setIsOpen(true);
        setUserNavigated(true);
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      } else if (e.key === 'ArrowUp') {
        if (suggestions.length === 0) return;
        e.preventDefault();
        setIsOpen(true);
        setUserNavigated(true);
        setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
      } else if (e.key === 'Enter') {
        if (enterPrefersSubmit && !userNavigated && onEnterSubmit) {
          e.preventDefault();
          onEnterSubmit(value);
          setIsOpen(false);
          return;
        }
        if (showDropdown && suggestions[activeIndex] && onSelectSuggestion) {
          e.preventDefault();
          handlePickSuggestion(suggestions[activeIndex]);
          return;
        }
        if (onEnterSubmit) {
          e.preventDefault();
          onEnterSubmit(value);
          setIsOpen(false);
        }
      } else if (e.key === 'Escape') {
        if (showDropdown) {
          e.preventDefault();
          setIsOpen(false);
        } else if (hasQuery) {
          e.preventDefault();
          handleClear();
        }
      }
    };

    const heightClass = size === 'xl' ? 'h-14 text-base' : 'h-[52px] text-[0.95rem]';
    const metaToneClass = (tone?: SearchSuggestion['metaTone']) => {
      switch (tone) {
        case 'amber':
          return 'text-[#A63608]';
        case 'red':
          return 'text-[#D9480F]';
        case 'emerald':
          return 'text-[#2B8A3E]';
        default:
          return 'text-[#1C1512]';
      }
    };

    return (
      <div ref={containerRef} className={`relative w-full ${className}`}>
        <div
          className={`flex w-full items-center gap-3 rounded-[10px] border-[1.5px] border-[#1C1512]/12 bg-white px-4 shadow-[0_2px_6px_rgba(0,0,0,0.03)] transition-colors focus-within:border-[#D9480F] focus-within:ring-2 focus-within:ring-[#D9480F]/15 ${heightClass}`}
        >
          <Search className="h-5 w-5 shrink-0 text-[#1C1512]/60" strokeWidth={2.5} />
          <input
            ref={inputRef}
            id={id}
            data-barcode-input={dataBarcodeInput ? 'true' : undefined}
            type="text"
            value={value}
            aria-label={ariaLabel ?? placeholder}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="h-full min-w-0 flex-1 bg-transparent font-semibold text-[#1C1512] placeholder:font-normal placeholder:text-[#9C948E] focus:outline-none"
          />

          {hasQuery && typeof resultCount === 'number' && (
            <span className="hidden shrink-0 font-mono text-xs font-bold text-[#1C1512]/60 tabular-nums sm:inline whitespace-nowrap">
              {resultCount === 1 ? '1 opção' : `${resultCount} opções`}
            </span>
          )}

          {hasQuery && (
            <button
              type="button"
              onClick={handleClear}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#1C1512]/50 transition-colors hover:bg-[#EDE8E4] hover:text-[#1C1512]"
              aria-label="Limpar pesquisa"
              title="Limpar pesquisa (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {showDropdown && (
          <div
            role="listbox"
            aria-label={suggestionHeading}
            className="absolute top-full right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-[12px] border-[1.5px] border-[#1C1512]/15 bg-white shadow-xl"
          >
            {suggestions.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-[#1C1512]/70">
                <span>{emptySuggestionText}</span>
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-xs font-bold text-[#D9480F] hover:underline whitespace-nowrap"
                >
                  Limpar busca
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-[#1C1512]/10 bg-[#FAF8F5] px-4 py-2 text-[11px] font-semibold text-[#1C1512]/60">
                  <span>{suggestionHeading}</span>
                  <span className="hidden sm:inline font-mono">
                    ↑↓ navegar · Enter confirmar · Esc fechar
                  </span>
                </div>
                <ul className="max-h-80 divide-y divide-[#1C1512]/10 overflow-y-auto">
                  {suggestions.map((item, idx) => {
                    const isBest = idx === 0;
                    const isHighlighted = idx === activeIndex;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handlePickSuggestion(item);
                          }}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                            isHighlighted
                              ? 'bg-[#FFE8CC]/70'
                              : isBest
                              ? 'bg-[#FFF4E6]/60 hover:bg-[#FFE8CC]/70'
                              : 'hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="truncate text-sm font-bold text-[#1C1512]">
                                {item.title}
                              </span>
                              {isBest && (
                                <span className="rounded bg-[#FFF4E6] px-1.5 py-0.5 text-[10px] font-bold text-[#A63608] whitespace-nowrap shrink-0">
                                  Melhor opção
                                </span>
                              )}
                            </div>
                            {item.subtitle && (
                              <p className="mt-0.5 truncate text-xs text-[#1C1512]/60">
                                {item.subtitle}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {item.meta && (
                              <span
                                className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${metaToneClass(
                                  item.metaTone
                                )}`}
                              >
                                {item.meta}
                              </span>
                            )}
                            {item.actionLabel && (
                              <span className="hidden items-center gap-1 rounded-md border border-[#1C1512]/15 bg-white px-2.5 py-1 text-xs font-semibold text-[#1C1512] sm:inline-flex whitespace-nowrap">
                                {isHighlighted && (
                                  <CornerDownLeft className="h-3 w-3 text-[#D9480F]" />
                                )}
                                {item.actionLabel}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);
