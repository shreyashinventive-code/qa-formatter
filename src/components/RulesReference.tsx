import React from 'react';

export const RulesReference: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto flex flex-col gap-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">Standardized Output Template</h2>
        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
          Every formatted ticket adheres strictly to this 6-field reporting structure, separated by
          horizontal dividers when multiple items are submitted together.
        </p>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-col">
            <p className="text-xs font-medium text-slate-500 mb-1.5">Basic Format</p>
            <pre className="flex-1 rounded-lg border border-slate-200 bg-slate-950 text-slate-100 p-4 text-xs font-mono leading-relaxed overflow-x-auto">
{`**Sr. No.:**
**Type:** Issue / Defect OR New Requirement
**Module:**
**URL:**
**Description:**
**Screenshot / Video (if applicable):**`}
            </pre>
          </div>

          <div className="flex flex-col">
            <p className="text-xs font-medium text-slate-500 mb-1.5">Populated Example</p>
            <pre className="flex-1 rounded-lg border border-slate-200 bg-slate-950 text-slate-100 p-4 text-xs font-mono leading-relaxed overflow-x-auto">
{`**Sr. No.:** 1
**Type:** Issue / Defect
**Module:** Operations - Manufacturing MRP
**URL:** https://erpconsolebeta.agcm89.in/operations/manufacturing_mrp.php?proposal=24&source_order=35
**Description:** Raw material quantity resets to 0 instead of 120 pcs after saving proposal #24 from source order 35, and the Save button remains in a loading state on retry.
**Screenshot / Video (if applicable):** N/A`}
            </pre>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="p-6">
          <h3 className="text-sm font-semibold text-slate-900">01. Module Detection from URL &amp; UI</h3>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            URL paths such as <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/operations/manufacturing_mrp.php</code> strip file extensions, replace underscores and hyphens with spaces, preserve ERP acronyms like MRP or GRN, and format cleanly as <span className="font-medium text-slate-900">Operations - Manufacturing MRP</span>. When no URL is provided, page headers or breadcrumbs visible in attached screenshots are used.
          </p>
        </div>

        <div className="p-6">
          <h3 className="text-sm font-semibold text-slate-900">02. Strict Type Classification</h3>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Tickets are classified exclusively as <span className="font-medium text-red-700">Issue / Defect</span> (errors, broken actions, calculation mismatches, layout overlaps, missing records) or <span className="font-medium text-teal-700">New Requirement</span> (adding, creating, or enhancing columns, filters, reports, or workflows). Ambiguous notes default to Issue / Defect.
          </p>
        </div>

        <div className="p-6">
          <h3 className="text-sm font-semibold text-slate-900">03. Visual Screenshot &amp; Video Inspection</h3>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Pasted or uploaded screenshots and screen recordings are inspected to extract on-screen error toasts, modal titles, column headers, IDs, and numerical discrepancies. The Screenshot / Video field summarizes the attached visual evidence or preserves external media links.
          </p>
        </div>

        <div className="p-6">
          <h3 className="text-sm font-semibold text-slate-900">04. Multi-Item Splitting &amp; Technical Retention</h3>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            Multiple bugs or requests pasted in a single message are split into separate blocks with sequential Sr. No. values while preserving exact proposal numbers, invoice IDs, order numbers, and expected vs. actual behavior.
          </p>
        </div>
      </div>
    </div>
  );
};
