/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Award, Plus, Star, ExternalLink, Trash2, ShieldCheck, FileText, Paperclip, Edit2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SkillCert, VaultAttachment } from '../../types';
import { formatReadableDate } from '../../utils/helpers';
import { DateTimePicker } from '../../components/DateTimePicker';
import { subscribeToQuickAction } from '../../utils/shortcuts';

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_SIZE = 20 * 1024 * 1024;
const ATTACHMENT_UPLOADS_ENABLED = false;
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH_PATTERN = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DATE_PATTERN = String.raw`(?:\b(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)\d{2}\b|\b(?:${MONTH_PATTERN})\s+\d{1,2},?\s+(?:19|20)\d{2}\b|\b\d{1,2}\s+(?:${MONTH_PATTERN}),?\s+(?:19|20)\d{2}\b)`;

function readAttachment(file: File): Promise<VaultAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({ fileName: file.name, mimeType: file.type || 'application/octet-stream', dataUrl: reader.result });
      } else {
        reject(new Error(`Unable to read ${file.name}.`));
      }
    };
    reader.onerror = () => reject(reader.error || new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function extractCertificateText(file: File): Promise<string> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .map((item) => ('str' in item ? `${item.str}${'hasEOL' in item && item.hasEOL ? '\n' : ' '}` : ''))
          .join('')
      );
    }
    return pages.join('\n');
  }

  return file.text();
}

function toIsoDate(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseCertificateDate(value: string): string | undefined {
  const yearFirst = value.match(/\b((?:19|20)\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (yearFirst) return toIsoDate(Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3]));

  const numeric = value.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.]((?:19|20)\d{2})\b/);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    if (first > 12) return toIsoDate(Number(numeric[3]), second, first);
    if (second > 12) return toIsoDate(Number(numeric[3]), first, second);
    return undefined;
  }

  const monthFirst = value.match(new RegExp(String.raw`\b(${MONTH_PATTERN})\s+(\d{1,2}),?\s+((?:19|20)\d{2})\b`, 'i'));
  const dayFirst = value.match(new RegExp(String.raw`\b(\d{1,2})\s+(${MONTH_PATTERN}),?\s+((?:19|20)\d{2})\b`, 'i'));
  const named = monthFirst
    ? { month: monthFirst[1], day: monthFirst[2], year: monthFirst[3] }
    : dayFirst
      ? { month: dayFirst[2], day: dayFirst[1], year: dayFirst[3] }
      : null;
  if (!named) return undefined;
  return toIsoDate(Number(named.year), MONTHS[named.month.slice(0, 3).toLowerCase()], Number(named.day));
}

function extractLabeledDate(text: string, labelPattern: string): string | undefined {
  const match = text.match(new RegExp(String.raw`(?:${labelPattern})[^\n]{0,40}?(${DATE_PATTERN})`, 'i'));
  return match ? parseCertificateDate(match[1]) : undefined;
}

function extractLabeledValue(text: string, labelPattern: string, followingLabels: string): string | undefined {
  const match = text.match(
    new RegExp(String.raw`(?:^|\b)(?:${labelPattern})\s*[:\-]\s*([\s\S]*?)(?=\s+(?:${followingLabels})\s*[:\-]|\s*$)`, 'i')
  );
  return match?.[1].trim().replace(/\s+/g, ' ');
}

function parseCertificateDetails(text: string) {
  const followingLabels =
    'issued\\s+by|awarded\\s+by|issuer|provider|organization|organisation|issue\\s+date|date\\s+issued|issued(?:\\s+on)?|awarded(?:\\s+on)?|valid\\s+from|expiry\\s+date|expiration\\s+date|expires?(?:\\s+on)?|valid\\s+(?:until|through)';
  const explicitName = extractLabeledValue(text, '(?:certificate|certification)\\s+(?:name|title)', followingLabels);
  const certificateLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length <= 120 && /\b(?:certificate|certification)\b/i.test(line) && !/\b(?:issued|expires?|valid|date)\b/i.test(line));
  const issuer = extractLabeledValue(
    text,
    'issued\\s+by|awarded\\s+by|issuer|provider|organization|organisation',
    'issue\\s+date|date\\s+issued|issued(?:\\s+on)?|awarded(?:\\s+on)?|valid\\s+from|expiry\\s+date|expiration\\s+date|expires?(?:\\s+on)?|valid\\s+(?:until|through)'
  );

  return {
    name: explicitName?.trim() || certificateLine,
    issuer: issuer?.trim(),
    issueDate: extractLabeledDate(text, 'issue\\s+date|date\\s+issued|issued(?:\\s+on)?|awarded(?:\\s+on)?|valid\\s+from'),
    expiryDate: extractLabeledDate(text, 'expiry\\s+date|expiration\\s+date|expires?(?:\\s+on)?|valid\\s+(?:until|through)'),
  };
}

export const SkillsView: React.FC = () => {
  const { skillsCerts, addSkillCert, updateSkillCert, deleteSkillCert } = useApp();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCert, setEditingCert] = useState<SkillCert | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SkillCert['category']>('Technical');
  const [type, setType] = useState<SkillCert['type']>('skill');
  const [issuer, setIssuer] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [proficiency, setProficiency] = useState(4);
  const [status, setStatus] = useState<SkillCert['status']>('certified');
  const [credentialUrl, setCredentialUrl] = useState('');
  const [attachments, setAttachments] = useState<VaultAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState('');
  const [extractionMessage, setExtractionMessage] = useState('');

  const openAddModal = (defaultType: SkillCert['type'] = 'skill') => {
    setEditingCert(null);
    setName('');
    setCategory('Technical');
    setType(defaultType);
    setIssuer('');
    setIssueDate('');
    setExpiryDate('');
    setProficiency(4);
    setStatus('certified');
    setCredentialUrl('');
    setAttachments([]);
    setAttachmentError('');
    setExtractionMessage('');
    setIsModalOpen(true);
  };

  useEffect(
    () => subscribeToQuickAction('skills', () => openAddModal('certification')),
    []
  );

  const openEditModal = (cert: SkillCert) => {
    setEditingCert(cert);
    setName(cert.name);
    setCategory(cert.category);
    setType(cert.type);
    setIssuer(cert.issuer || '');
    setIssueDate(cert.issueDate || '');
    setExpiryDate(cert.expiryDate || '');
    setProficiency(cert.proficiency);
    setStatus(cert.status);
    setCredentialUrl(cert.credentialUrl || '');
    setAttachments(cert.attachments || []);
    setAttachmentError('');
    setExtractionMessage('');
    setIsModalOpen(true);
  };

  const handleAttachmentSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    setAttachmentError('');
    setExtractionMessage('');
    if (files.length === 0) return;

    const isPdf = (file: File) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isText = (file: File) => file.type === 'text/plain' || /\.(txt|md)$/i.test(file.name);
    const unsupported = files.find((file) => !file.type.startsWith('image/') && !isPdf(file) && !isText(file));
    if (unsupported) {
      setAttachmentError(`${unsupported.name} is not an image, PDF, or text file.`);
      return;
    }

    const oversized = files.find((file) => file.size > MAX_ATTACHMENT_SIZE);
    if (oversized) {
      setAttachmentError(`${oversized.name} exceeds the 10 MB per-file limit.`);
      return;
    }

    const currentSize = attachments.reduce((total, attachment) => total + Math.floor(attachment.dataUrl.length * 0.75), 0);
    const addedSize = files.reduce((total, file) => total + file.size, 0);
    if (currentSize + addedSize > MAX_TOTAL_ATTACHMENT_SIZE) {
      setAttachmentError('Attachments for one certification cannot exceed 20 MB.');
      return;
    }

    try {
      const newAttachments = await Promise.all(files.map(readAttachment));
      setAttachments((previous) => [...previous, ...newAttachments]);
      setType('certification');
    } catch (error) {
      console.error('Unable to read certification attachment:', error);
      setAttachmentError(error instanceof Error ? error.message : 'Unable to read the selected attachment.');
      return;
    }

    const textFiles = files.filter((file) => isPdf(file) || isText(file));
    const extractionFailures: string[] = [];
    const extractedTexts = await Promise.all(
      textFiles.map(async (file) => {
        try {
          return await extractCertificateText(file);
        } catch (error) {
          console.error(`Unable to extract text from ${file.name}:`, error);
          extractionFailures.push(file.name);
          return '';
        }
      })
    );
    const details = parseCertificateDetails(extractedTexts.filter(Boolean).join('\n'));
    if (details.name && !name.trim()) setName(details.name);
    if (details.issuer && !issuer.trim()) setIssuer(details.issuer);
    if (details.issueDate && !issueDate) setIssueDate(details.issueDate);
    if (details.expiryDate && !expiryDate) setExpiryDate(details.expiryDate);

    const messages = [];
    if (details.name || details.issuer || details.issueDate || details.expiryDate) {
      messages.push('Found details in selectable document text. Review the fields before saving.');
    } else if (textFiles.length > 0) {
      messages.push('File attached, but no matching certification details were found in selectable text.');
    }
    if (files.some((file) => file.type.startsWith('image/'))) {
      messages.push('Image attachments are saved, but scanned-image OCR is not available.');
    }
    if (extractionFailures.length > 0) {
      messages.push(`Could not read text from: ${extractionFailures.join(', ')}.`);
    }
    setExtractionMessage(messages.join(' '));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setAttachmentError('');
    try {
      const data = {
        name: name.trim(),
        category,
        type,
        issuer: issuer.trim() || undefined,
        issueDate: issueDate || undefined,
        expiryDate: expiryDate || undefined,
        proficiency,
        status,
        credentialUrl: credentialUrl.trim() || undefined,
        attachments,
      };
      if (editingCert) {
        await updateSkillCert({ ...editingCert, ...data });
      } else {
        await addSkillCert(data);
      }
      setIsModalOpen(false);
    } catch (error) {
      console.error('Unable to save certification:', error);
      setAttachmentError('Unable to save this certification. Check browser storage space and try again.');
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-primary-theme flex items-center gap-2">
            <Award className="w-7 h-7 text-accent-theme" /> Certification & Skills Tracker
          </h2>
          <p className="text-xs sm:text-sm text-secondary-theme mt-1">
            Map out core professional proficiencies, credentials, certifications, and renewal dates.
          </p>
        </div>

        <button
          onClick={() => openAddModal()}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent-theme text-white text-xs font-semibold hover:bg-accent-hover transition-colors shadow-xs self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Add Skill / Certification
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {skillsCerts.map((sc) => (
          <div
            key={sc.id}
            className="bg-card-theme rounded-2xl border border-theme p-5 shadow-xs flex flex-col justify-between hover:border-strong-theme transition-all"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-secondary-theme text-secondary-theme">
                  {sc.category}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-accent-light-theme text-accent-theme uppercase">
                  {sc.type}
                </span>
              </div>

              <h3 className="text-base font-bold text-primary-theme mt-2.5 leading-snug">{sc.name}</h3>
              {sc.issuer && (
                <p className="text-xs text-secondary-theme mt-0.5 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-accent-theme" /> Issued by {sc.issuer}
                </p>
              )}

              {/* Proficiency Level Bar */}
              <div className="mt-4 space-y-1">
                <div className="flex justify-between text-xs text-secondary-theme">
                  <span>Proficiency</span>
                  <div className="flex text-amber-400">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3.5 h-3.5 ${i < sc.proficiency ? 'fill-amber-400' : 'text-theme'}`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {(sc.issueDate || sc.expiryDate) && (
                <div className="mt-3 pt-2 border-t border-subtle-theme flex justify-between text-[11px] text-muted-theme font-mono">
                  {sc.issueDate && <span>Issued: {formatReadableDate(sc.issueDate)}</span>}
                  {sc.expiryDate && <span>Expires: {formatReadableDate(sc.expiryDate)}</span>}
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-theme flex items-center justify-between text-xs text-secondary-theme">
              {sc.credentialUrl ? (
                <a
                  href={sc.credentialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent-theme hover:underline flex items-center gap-1 font-semibold text-[11px]"
                >
                  Verify <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="text-[11px] text-muted-theme capitalize">{sc.status}</span>
              )}

              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEditModal(sc)}
                  className="p-1 rounded text-secondary-theme hover:text-accent-theme"
                  title="Edit skill or certification"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => deleteSkillCert(sc.id)}
                  className="p-1 rounded text-secondary-theme hover:text-rose-500"
                  title="Delete skill or certification"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {sc.attachments && sc.attachments.length > 0 && (
              <div className="mt-3 space-y-1">
                {sc.attachments.map((attachment, index) => (
                  <a
                    key={`${attachment.fileName}-${index}`}
                    href={attachment.dataUrl}
                    target="_blank"
                    rel="noreferrer"
                    download={attachment.fileName}
                    className="flex items-center gap-2 rounded-lg bg-card-hover/50 p-2 text-xs text-accent-theme hover:underline"
                  >
                    {attachment.mimeType.startsWith('image/') ? (
                      <img src={attachment.dataUrl} alt={attachment.fileName} className="w-9 h-9 object-cover rounded" />
                    ) : (
                      <FileText className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate">{attachment.fileName}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-modal-theme rounded-2xl border border-theme p-6 text-primary-theme shadow-2xl space-y-4">
            <h3 className="font-bold text-lg">{editingCert ? 'Edit Skill or Certification' : 'Add Skill or Certification'}</h3>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AWS Solutions Architect or Rust"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-input-theme border border-theme text-sm font-medium"
                />
              </div>

              <div>
                {ATTACHMENT_UPLOADS_ENABLED && (
                  <>
                    <label htmlFor="cert-attachments" className="block text-xs font-semibold text-secondary-theme uppercase mb-1">
                      Attach Images, PDFs, or Text Files (10 MB each, 20 MB total)
                    </label>
                    <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl bg-input-theme border border-dashed border-theme text-xs text-secondary-theme cursor-pointer hover:border-accent-theme">
                      <Paperclip className="w-4 h-4" />
                      Choose files
                      <input
                        id="cert-attachments"
                        type="file"
                        accept="image/*,application/pdf,.txt,.md,text/plain"
                        multiple
                        onChange={handleAttachmentSelect}
                        className="sr-only"
                      />
                    </label>
                    <p className="mt-1 text-[10px] text-muted-theme">
                      Text is extracted locally from PDFs with selectable text and TXT/MD files. Scanned PDFs and images are attached without OCR.
                    </p>
                  </>
                )}
                {attachments.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {attachments.map((attachment, index) => (
                      <li key={`${attachment.fileName}-${index}`} className="flex items-center justify-between gap-2 text-xs text-secondary-theme">
                        <span className="truncate">{attachment.fileName}</span>
                        <button
                          type="button"
                          onClick={() => setAttachments((previous) => previous.filter((_, itemIndex) => itemIndex !== index))}
                          className="shrink-0 text-rose-500 hover:underline"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {extractionMessage && <p role="status" className="mt-2 text-xs text-secondary-theme">{extractionMessage}</p>}
                {attachmentError && <p role="alert" className="mt-2 text-xs text-rose-500">{attachmentError}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-input-theme border border-theme text-xs"
                  >
                    <option value="skill">Skill</option>
                    <option value="certification">Certification</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-input-theme border border-theme text-xs"
                  >
                    <option value="Technical">Technical</option>
                    <option value="Soft Skills">Soft Skills</option>
                    <option value="Languages">Languages</option>
                    <option value="Creative">Creative</option>
                    <option value="Business">Business</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Issuer / Institution (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Amazon Web Services, Scrum.org"
                  value={issuer}
                  onChange={(e) => setIssuer(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-input-theme border border-theme text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Credential URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={credentialUrl}
                  onChange={(e) => setCredentialUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-input-theme border border-theme text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Issue Date</label>
                  <DateTimePicker
                    type="date"
                    value={issueDate}
                    onChange={setIssueDate}
                    ariaLabel="Certificate issue date"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Expiry Date</label>
                  <DateTimePicker
                    type="date"
                    value={expiryDate}
                    onChange={setExpiryDate}
                    ariaLabel="Certificate expiry date"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-secondary-theme uppercase mb-1">Proficiency (1 - 5)</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={proficiency}
                  onChange={(e) => setProficiency(Number(e.target.value))}
                  className="w-full accent-accent-theme cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-theme">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs text-secondary-theme hover:bg-card-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-accent-theme text-white text-xs font-semibold hover:bg-accent-hover"
                >
                  {editingCert ? 'Save Changes' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
