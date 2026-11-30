'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useBagStore } from '@/data/bagStore';
import { useRunStore } from '@/data/runStore';
import {
  SHOP_CATEGORIES,
  SHOP_COPY,
  SHOP_PRODUCTS,
  type ShopCategory,
  type ShopProduct,
} from '@/data/shopData';

type CheckoutStep = 'bag' | 'form' | 'done';

const CONTACT_EMAIL = 'julian@jbrunet.com';

export function ShopView() {
  const locale = useRunStore((s) => s.locale);
  const items = useBagStore((s) => s.items);
  const drawerOpen = useBagStore((s) => s.drawerOpen);
  const addItem = useBagStore((s) => s.addItem);
  const updateQty = useBagStore((s) => s.updateQty);
  const removeItem = useBagStore((s) => s.removeItem);
  const clearBag = useBagStore((s) => s.clearBag);
  const setDrawerOpen = useBagStore((s) => s.setDrawerOpen);

  const t = SHOP_COPY[locale];
  const [category, setCategory] = useState<ShopCategory>('ALL');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(SHOP_PRODUCTS.map((p) => [p.id, p.variants[0]]))
  );
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [step, setStep] = useState<CheckoutStep>('bag');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerNotes, setBuyerNotes] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const visibleProducts = useMemo(() => {
    if (category === 'ALL') return SHOP_PRODUCTS;
    return SHOP_PRODUCTS.filter((p) => p.category === category);
  }, [category]);

  const productMap = useMemo(
    () => new Map<string, ShopProduct>(SHOP_PRODUCTS.map((p) => [p.id, p])),
    []
  );

  const bagCount = useMemo(
    () => items.reduce((sum, line) => sum + line.quantity, 0),
    [items]
  );

  const bagSubtotal = useMemo(
    () =>
      items.reduce((sum, line) => {
        const prod = productMap.get(line.productId);
        return sum + (prod ? prod.priceCad * line.quantity : 0);
      }, 0),
    [items, productMap]
  );

  useEffect(() => {
    if (!drawerOpen) {
      setStep('bag');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, setDrawerOpen]);

  const handleAdd = (product: ShopProduct) => {
    const variant = selectedVariants[product.id] ?? product.variants[0];
    addItem(product.id, variant);
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((prev) => (prev === product.id ? null : prev));
    }, 1200);
  };

  const getStatusLabel = (status: ShopProduct['status']) => {
    if (status === 'MADE_TO_ORDER') return t.statusMadeToOrder;
    if (status === 'DROP_01') return t.statusDrop;
    return t.statusAvailable;
  };

  const orderSummaryText = useMemo(() => {
    const lines = items.map((line) => {
      const prod = productMap.get(line.productId);
      const label = prod ? `${prod.sku} · ${prod.name[locale]}` : line.productId;
      const lineTotal = prod ? prod.priceCad * line.quantity : 0;
      return `- ${line.quantity}x ${label} [${line.variantLabel}] — $${lineTotal} CAD`;
    });
    return [
      `JBRUNET.COM / ALPINE LAB ORDER`,
      `Name: ${buyerName.trim() || '—'}`,
      `Email: ${buyerEmail.trim() || '—'}`,
      `Items:`,
      ...lines,
      `Estimated Total: $${bagSubtotal} CAD`,
      `Notes: ${buyerNotes.trim() || '—'}`,
    ].join('\n');
  }, [items, productMap, locale, buyerName, buyerEmail, bagSubtotal, buyerNotes]);

  const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    `Alpine Lab Order — ${buyerName.trim() || 'Reservation'}`
  )}&body=${encodeURIComponent(orderSummaryText)}`;

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(orderSummaryText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="shop-container">
      <header className="shop-header">
        <div className="shop-header-top">
          <span className="hub-page-tag">{t.tag}</span>
          <button
            type="button"
            className={`shop-bag-trigger tabular-nums ${
              bagCount > 0 ? 'has-items' : ''
            }`}
            onClick={() => setDrawerOpen(true)}
          >
            <span>{t.bagBtn}</span>
            <span className="shop-bag-count">[{bagCount}]</span>
          </button>
        </div>

        <h1 className="shop-title">{t.title}</h1>
        <p className="shop-lead">{t.lead}</p>

        <div className="hub-switchboard shop-filter-bar" role="tablist" aria-label={t.filterAria}>
          {SHOP_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              className={`hub-mode-btn ${category === cat.id ? 'is-active' : ''}`}
              onClick={() => setCategory(cat.id)}
            >
              {cat.label[locale]}
            </button>
          ))}
        </div>
      </header>

      <section className="shop-grid" aria-label={t.title}>
        {visibleProducts.map((product) => {
          const activeVariant =
            selectedVariants[product.id] ?? product.variants[0];
          const isAdded = justAddedId === product.id;

          return (
            <article key={product.id} className="shop-card">
              <div className="shop-card-head tabular-nums">
                <span className="shop-sku">{product.sku}</span>
                <span
                  className={`hub-badge ${
                    product.status === 'DROP_01' ? 'hub-badge-accent' : ''
                  }`}
                >
                  {getStatusLabel(product.status)}
                </span>
              </div>

              <figure className="shop-media-frame">
                <picture className="media-slot-picture">
                  <source srcSet={product.imageAvif} type="image/avif" />
                  <source srcSet={product.imageWebp} type="image/webp" />
                  <img
                    src={product.imageWebp}
                    alt={product.imageAlt[locale]}
                    width={1200}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="media-slot-img pos-center"
                  />
                </picture>
              </figure>

              <div className="shop-card-body">
                <div className="shop-title-row">
                  <h2 className="shop-product-title">{product.name[locale]}</h2>
                  <span className="shop-price tabular-nums">
                    ${product.priceCad} <span className="shop-currency">CAD</span>
                  </span>
                </div>

                <p className="shop-product-tagline">{product.tagline[locale]}</p>
                <p className="shop-product-desc">{product.description[locale]}</p>

                <dl className="shop-spec-sheet tabular-nums">
                  {product.specs.map((spec) => (
                    <div key={spec.label.en} className="shop-spec-row">
                      <dt>{spec.label[locale]}</dt>
                      <dd>{spec.value[locale]}</dd>
                    </div>
                  ))}
                </dl>

                <div className="shop-variants-block">
                  <span className="hub-field-label">{t.variantLabel}</span>
                  <div className="shop-variant-row" role="group" aria-label={t.variantLabel}>
                    {product.variants.map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`shop-variant-btn ${
                          activeVariant === v ? 'is-active' : ''
                        }`}
                        aria-pressed={activeVariant === v}
                        onClick={() =>
                          setSelectedVariants((prev) => ({
                            ...prev,
                            [product.id]: v,
                          }))
                        }
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="hub-btn hub-btn-accent shop-add-btn"
                  onClick={() => handleAdd(product)}
                >
                  {isAdded
                    ? t.addedLabel
                    : product.status === 'DROP_01'
                    ? `${t.reserveDrop} · $${product.priceCad}`
                    : `${t.addToBag} · $${product.priceCad}`}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* Ecosystem Bridges: Tools & Custom Club Inquiries */}
      <section className="shop-footer-bridges" aria-label="Related services">
        <div className="hub-shop-bridge">
          <p className="hub-shop-bridge-lead">{t.toolsBridgeLabel}</p>
          <Link href="/hub?mode=calc" className="hub-btn hub-btn-secondary">
            {t.toolsBridgeCta}
          </Link>
        </div>
        <div className="hub-shop-bridge">
          <p className="hub-shop-bridge-lead">{t.clubBannerLabel}</p>
          <Link href="/partners" className="hub-btn hub-btn-secondary">
            {t.clubBannerCta}
          </Link>
        </div>
      </section>

      {/* Slide-Up / Slide-Over Swiss Architectural Bag & Express Reservation Sheet */}
      {drawerOpen && (
        <div
          className="shop-bag-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside
            className="shop-bag-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t.bagTitle}
            data-lenis-prevent
          >
            <div className="shop-bag-head">
              <h2 className="shop-bag-title tabular-nums">
                {step === 'bag'
                  ? `${t.bagTitle} [${bagCount}]`
                  : step === 'form'
                  ? t.checkoutTitle
                  : t.checkoutDoneTitle}
              </h2>
              <button
                type="button"
                className="mobile-drawer-close-btn"
                onClick={() => setDrawerOpen(false)}
              >
                {t.bagClose} ×
              </button>
            </div>

            {step === 'bag' && (
              <div className="shop-bag-body">
                {items.length === 0 ? (
                  <p className="shop-bag-empty">{t.bagEmpty}</p>
                ) : (
                  <>
                    <ul className="shop-bag-list">
                      {items.map((line) => {
                        const prod = productMap.get(line.productId);
                        if (!prod) return null;
                        return (
                          <li
                            key={`${line.productId}-${line.variantLabel}`}
                            className="shop-bag-item"
                          >
                            <div className="shop-bag-item-info">
                              <div className="shop-bag-item-name">
                                {prod.name[locale]}
                              </div>
                              <div className="shop-bag-item-meta tabular-nums">
                                {prod.sku} · {line.variantLabel} · $
                                {prod.priceCad * line.quantity} CAD
                              </div>
                            </div>

                            <div className="shop-bag-qty-controls tabular-nums">
                              <button
                                type="button"
                                className="shop-qty-btn"
                                aria-label="Decrease quantity"
                                onClick={() =>
                                  updateQty(line.productId, line.variantLabel, -1)
                                }
                              >
                                −
                              </button>
                              <span className="shop-qty-val">{line.quantity}</span>
                              <button
                                type="button"
                                className="shop-qty-btn"
                                aria-label="Increase quantity"
                                onClick={() =>
                                  updateQty(line.productId, line.variantLabel, 1)
                                }
                              >
                                +
                              </button>
                              <button
                                type="button"
                                className="shop-remove-btn"
                                onClick={() =>
                                  removeItem(line.productId, line.variantLabel)
                                }
                              >
                                {t.bagRemove}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="shop-bag-summary tabular-nums">
                      <div className="shop-bag-total-row">
                        <span>{t.bagSubtotal}</span>
                        <span className="shop-bag-total-val">
                          ${bagSubtotal} CAD
                        </span>
                      </div>
                      <p className="shop-bag-note">{t.bagExpressNote}</p>
                      <div className="shop-bag-actions">
                        <button
                          type="button"
                          className="hub-btn hub-btn-accent shop-add-btn"
                          onClick={() => setStep('form')}
                        >
                          {t.bagCheckoutBtn}
                        </button>
                        <button
                          type="button"
                          className="hub-btn hub-btn-secondary"
                          onClick={clearBag}
                        >
                          {t.bagClearBtn}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {step === 'form' && (
              <form
                className="shop-bag-body shop-checkout-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setStep('done');
                }}
              >
                <p className="shop-bag-note">{t.checkoutLead}</p>

                <div className="hub-field">
                  <label htmlFor="shop-buyer-name" className="hub-field-label">
                    {t.checkoutName}
                  </label>
                  <input
                    id="shop-buyer-name"
                    type="text"
                    required
                    className="hub-input"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                  />
                </div>

                <div className="hub-field">
                  <label htmlFor="shop-buyer-email" className="hub-field-label">
                    {t.checkoutEmail}
                  </label>
                  <input
                    id="shop-buyer-email"
                    type="email"
                    required
                    className="hub-input"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                  />
                </div>

                <div className="hub-field">
                  <label htmlFor="shop-buyer-notes" className="hub-field-label">
                    {t.checkoutNotes}
                  </label>
                  <textarea
                    id="shop-buyer-notes"
                    rows={3}
                    className="hub-input shop-textarea"
                    value={buyerNotes}
                    onChange={(e) => setBuyerNotes(e.target.value)}
                  />
                </div>

                <div className="shop-bag-actions">
                  <button type="submit" className="hub-btn hub-btn-accent shop-add-btn">
                    {t.checkoutSubmit}
                  </button>
                  <button
                    type="button"
                    className="hub-btn hub-btn-secondary"
                    onClick={() => setStep('bag')}
                  >
                    {t.checkoutBack}
                  </button>
                </div>
              </form>
            )}

            {step === 'done' && (
              <div className="shop-bag-body shop-checkout-done">
                <p className="shop-bag-note">{t.checkoutDoneBody}</p>
                <pre className="shop-order-preview">{orderSummaryText}</pre>
                <div className="shop-bag-actions">
                  <a href={mailtoHref} className="hub-btn hub-btn-accent shop-add-btn">
                    {t.checkoutMailto}
                  </a>
                  <button
                    type="button"
                    className="hub-btn hub-btn-secondary"
                    onClick={() => void handleCopySummary()}
                  >
                    {copiedSummary ? t.checkoutCopied : t.checkoutCopy}
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
