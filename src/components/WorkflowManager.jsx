import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive, ChevronDown, ChevronRight, ClipboardList, CornerDownRight,
  Pencil, Plus, RotateCcw, Save, Search, X, ArrowDown, ArrowUp,
} from 'lucide-react';

const sortSteps = (a, b) =>
  Number(a.step_order) - Number(b.step_order) ||
  String(a.created_at || '').localeCompare(String(b.created_at || ''));

const buildChildren = (steps) => {
  const map = new Map();
  steps.forEach((step) => {
    const key = step.parent_step_id || null;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(step);
  });
  map.forEach((items) => items.sort(sortSteps));
  return map;
};

const collectDescendantIds = (stepId, childrenMap) => {
  const result = [];
  const visit = (parentId) => {
    (childrenMap.get(parentId) || []).forEach((child) => {
      result.push(child.id);
      visit(child.id);
    });
  };
  visit(stepId);
  return result;
};

/**
 * Service workflow editor.
 * parent_step_id is a self-reference, so the tree can be nested to any depth.
 * Template removal is soft-delete to preserve treatment history.
 */
export default function WorkflowManager({ open, services, supabase, onClose, onChanged }) {
  const [serviceId, setServiceId] = useState('');
  const [steps, setSteps] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [addingTo, setAddingTo] = useState(undefined); // undefined = closed; null = root; UUID = nested parent
  const [newName, setNewName] = useState('');

  const activeServices = services || [];
  const childrenMap = useMemo(() => buildChildren(steps), [steps]);
  const roots = childrenMap.get(null) || [];

  const loadSteps = useCallback(async (selectedServiceId) => {
    if (!selectedServiceId) {
      setSteps([]);
      return;
    }
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('service_workflow_steps')
      .select('id, service_id, parent_step_id, step_name, step_order, is_active, created_at, updated_at')
      .eq('service_id', selectedServiceId)
      .order('step_order', { ascending: true });
    if (loadError) {
      console.error('load workflow templates:', loadError);
      setError(loadError.message || 'Không thể tải quy trình của dịch vụ.');
      setSteps([]);
    } else {
      setSteps(data || []);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    if (!open) return;
    const initial = serviceId || (activeServices[0]?.id ? String(activeServices[0].id) : '');
    if (initial && initial !== serviceId) setServiceId(initial);
  // Open manager initializes the service; subsequent changes are handled by the next effect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open && serviceId) loadSteps(serviceId);
  }, [open, serviceId, loadSteps]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !editingId && addingTo === undefined) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editingId, addingTo, onClose]);

  const visibleSteps = useMemo(
    () => steps.filter((step) => showArchived || step.is_active),
    [steps, showArchived]
  );
  const visibleChildrenMap = useMemo(() => buildChildren(visibleSteps), [visibleSteps]);

  const nodeMatches = (step) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLocaleLowerCase();
    if (step.step_name.toLocaleLowerCase().includes(needle)) return true;
    return (visibleChildrenMap.get(step.id) || []).some(nodeMatches);
  };

  const refresh = async (message) => {
    await loadSteps(serviceId);
    if (onChanged) await onChanged();
    if (message) setNotice(message);
  };

  const beginEdit = (step) => {
    setEditingId(step.id);
    setEditName(step.step_name);
    setError('');
    setNotice('');
  };

  const cancelEdit = () => {
    setEditingId('');
    setEditName('');
  };

  const saveEdit = async (event, step) => {
    event?.preventDefault();
    const name = editName.trim();
    if (!name) {
      setError('Tên bước không được để trống.');
      return;
    }
    if (name === step.step_name) {
      cancelEdit();
      return;
    }
    setSavingId(step.id);
    setError('');
    setNotice('');
    const { error: templateError } = await supabase
      .from('service_workflow_steps')
      .update({ step_name: name, updated_at: new Date().toISOString() })
      .eq('id', step.id);
    if (templateError) {
      setSavingId('');
      setError(templateError.message || 'Không thể lưu tên bước.');
      return;
    }
    const { error: snapshotError } = await supabase
      .from('treatment_progress_steps')
      .update({ step_name: name, updated_at: new Date().toISOString() })
      .eq('source_step_id', step.id);
    setSavingId('');
    cancelEdit();
    if (snapshotError) {
      console.error('sync workflow name:', snapshotError);
      setError('Tên mẫu đã lưu nhưng chưa đồng bộ được toàn bộ phiếu điều trị. Hãy tải lại để kiểm tra.');
      await loadSteps(serviceId);
      return;
    }
    await refresh('Đã cập nhật tên bước và đồng bộ tới các phiếu điều trị.');
  };

  const addStep = async (event, parentId) => {
    event?.preventDefault();
    const name = newName.trim();
    if (!name || !serviceId) return;
    const siblings = steps.filter((step) => (step.parent_step_id || null) === parentId);
    const nextOrder = siblings.reduce((max, step) => Math.max(max, Number(step.step_order) || 0), 0) + 1;
    const busyKey = parentId || 'root';
    setSavingId(busyKey);
    setError('');
    setNotice('');
    const { error: insertError } = await supabase.from('service_workflow_steps').insert({
      service_id: Number(serviceId),
      parent_step_id: parentId,
      step_name: name,
      step_order: nextOrder,
      is_active: true,
    });
    setSavingId('');
    if (insertError) {
      console.error('insert workflow template:', insertError);
      setError(insertError.message || 'Không thể thêm bước.');
      return;
    }
    setNewName('');
    setAddingTo(undefined);
    if (parentId) setCollapsed((current) => ({ ...current, [parentId]: false }));
    await refresh(parentId ? 'Đã thêm bước vào cấp hiện tại.' : 'Đã thêm bước chính vào quy trình.');
  };

  const archiveStep = async (step) => {
    const descendantIds = collectDescendantIds(step.id, childrenMap);
    const count = descendantIds.length;
    const confirmed = window.confirm(
      `Ngừng sử dụng “${step.step_name}”?${count ? `\n\nCó ${count} bước con ở các cấp bên dưới. Tất cả sẽ được ngừng sử dụng cùng bước này.` : ''}\n\nLịch sử trên các phiếu điều trị sẽ được giữ nguyên.`
    );
    if (!confirmed) return;
    setSavingId(step.id);
    setError('');
    setNotice('');
    const { error: archiveError } = await supabase
      .from('service_workflow_steps')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('id', [step.id, ...descendantIds]);
    setSavingId('');
    if (archiveError) {
      setError(archiveError.message || 'Không thể ngừng sử dụng bước.');
      return;
    }
    await refresh('Đã ngừng sử dụng bước và các cấp bên dưới. Lịch sử điều trị được giữ nguyên.');
  };

  const restoreStep = async (step) => {
    if (step.parent_step_id) {
      const parent = steps.find((item) => item.id === step.parent_step_id);
      if (!parent?.is_active) {
        setError('Cần khôi phục bước cha trước khi khôi phục bước này.');
        return;
      }
    }
    setSavingId(step.id);
    setError('');
    const siblings = steps.filter((item) => (item.parent_step_id || null) === (step.parent_step_id || null));
    const nextOrder = siblings.reduce((max, item) => Math.max(max, Number(item.step_order) || 0), 0) + 1;
    const { error: restoreError } = await supabase
      .from('service_workflow_steps')
      .update({ is_active: true, step_order: nextOrder, updated_at: new Date().toISOString() })
      .eq('id', step.id);
    setSavingId('');
    if (restoreError) {
      setError(restoreError.message || 'Không thể khôi phục bước.');
      return;
    }
    await refresh('Đã khôi phục bước. Các treatment hiện có sẽ được bổ sung snapshot nếu còn thiếu.');
  };

  const moveStep = async (step, direction, siblings) => {
    const index = siblings.findIndex((item) => item.id === step.id);
    const target = siblings[index + direction];
    if (!target) return;
    setSavingId(step.id);
    setError('');
    setNotice('');
    const currentOrder = Number(step.step_order);
    const targetOrder = Number(target.step_order);
    const temporaryOrder = Math.max(...siblings.map((item) => Number(item.step_order) || 0), 0) + 100000;
    const updateTemplate = (id, order) => supabase
      .from('service_workflow_steps')
      .update({ step_order: order, updated_at: new Date().toISOString() })
      .eq('id', id);

    let result = await updateTemplate(step.id, temporaryOrder);
    if (!result.error) result = await updateTemplate(target.id, currentOrder);
    if (!result.error) result = await updateTemplate(step.id, targetOrder);
    if (result.error) {
      setSavingId('');
      setError(result.error.message || 'Không thể sắp xếp bước.');
      await loadSteps(serviceId);
      return;
    }

    const firstSnapshot = await supabase.from('treatment_progress_steps')
      .update({ step_order: targetOrder, updated_at: new Date().toISOString() })
      .eq('source_step_id', step.id);
    const secondSnapshot = await supabase.from('treatment_progress_steps')
      .update({ step_order: currentOrder, updated_at: new Date().toISOString() })
      .eq('source_step_id', target.id);
    setSavingId('');
    if (firstSnapshot.error || secondSnapshot.error) {
      setError('Thứ tự mẫu đã đổi nhưng chưa đồng bộ được toàn bộ phiếu điều trị. Hãy tải lại và kiểm tra.');
      await loadSteps(serviceId);
      return;
    }
    await refresh('Đã cập nhật thứ tự trong cùng cấp.');
  };

  const totalActive = steps.filter((step) => step.is_active).length;
  const totalArchived = steps.length - totalActive;

  if (!open) return null;

  const renderNode = (step, depth = 0, position = 0, siblings = []) => {
    const children = visibleChildrenMap.get(step.id) || [];
    const matchingChildren = children.filter(nodeMatches);
    const isCollapsed = !!collapsed[step.id];
    const isEditing = editingId === step.id;
    const isAdding = addingTo === step.id;
    const activeSiblings = siblings.filter((item) => item.is_active);
    const siblingIndex = activeSiblings.findIndex((item) => item.id === step.id);
    const hasChildren = children.length > 0;
    const label = `${depth === 0 ? 'Bước' : 'Cấp ' + (depth + 1)} ${position + 1}`;

    return (
      <li key={step.id} className="min-w-0">
        <div className={`group flex min-w-0 items-start gap-2 border-b border-slate-100 px-2 py-2.5 hover:bg-slate-50/80 ${!step.is_active ? 'bg-slate-50/70' : ''}`}>
          <button
            type="button"
            onClick={() => setCollapsed((current) => ({ ...current, [step.id]: !current[step.id] }))}
            disabled={!hasChildren && !isAdding}
            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-200 disabled:invisible focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={isCollapsed ? `Mở ${step.step_name}` : `Thu gọn ${step.step_name}`}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </button>
          <span className="w-6 shrink-0 pt-1 text-[11px] tabular-nums text-slate-400">{position + 1}.</span>
          <div className="min-w-0 flex-1">
            {isEditing ? (
              <form onSubmit={(event) => saveEdit(event, step)} className="flex flex-col gap-2 sm:flex-row">
                <input
                  autoFocus
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Escape') cancelEdit(); }}
                  aria-label={`Tên ${label.toLowerCase()}`}
                  className="input-portal min-h-9 min-w-0 flex-1 py-1.5 text-sm"
                />
                <div className="flex gap-1">
                  <button type="submit" disabled={!editName.trim() || savingId === step.id} className="inline-flex min-h-9 items-center gap-1 bg-primary px-2.5 text-xs font-medium text-white disabled:opacity-50"><Save size={13} /> Lưu</button>
                  <button type="button" onClick={cancelEdit} className="min-h-9 px-2 text-xs text-slate-600 hover:bg-slate-100">Hủy</button>
                </div>
              </form>
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`break-words text-sm ${depth === 0 ? 'font-semibold text-slate-900' : 'text-slate-700'} ${!step.is_active ? 'line-through text-slate-400' : ''}`}>{step.step_name}</span>
                {depth > 0 && <span className="text-[10px] text-slate-400">Cấp {depth + 1}</span>}
                {!step.is_active && <span className="text-[11px] text-amber-700">Đã ngừng</span>}
                {hasChildren && <span className="text-[11px] text-slate-400">{children.length} bước trực tiếp</span>}
              </div>
            )}
          </div>
          {!isEditing && (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-0.5 opacity-100 sm:opacity-70 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              {step.is_active ? (
                <>
                  <button type="button" onClick={() => moveStep(step, -1, activeSiblings)} disabled={siblingIndex <= 0 || !!savingId} className="inline-flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-slate-200 disabled:opacity-25" aria-label={`Di chuyển ${step.step_name} lên`}><ArrowUp size={14} /></button>
                  <button type="button" onClick={() => moveStep(step, 1, activeSiblings)} disabled={siblingIndex === activeSiblings.length - 1 || !!savingId} className="inline-flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-slate-200 disabled:opacity-25" aria-label={`Di chuyển ${step.step_name} xuống`}><ArrowDown size={14} /></button>
                  <button type="button" onClick={() => beginEdit(step)} className="inline-flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-slate-200" aria-label={`Sửa ${step.step_name}`}><Pencil size={14} /></button>
                  <button type="button" onClick={() => { setAddingTo(step.id); setNewName(''); setCollapsed((current) => ({ ...current, [step.id]: false })); }} className="inline-flex h-8 items-center gap-1 px-2 text-xs text-slate-600 hover:bg-slate-200"><Plus size={13} /> Thêm cấp dưới</button>
                  <button type="button" onClick={() => archiveStep(step)} disabled={!!savingId} className="inline-flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-40" aria-label={`Ngừng sử dụng ${step.step_name}`}><Archive size={14} /></button>
                </>
              ) : (
                <button type="button" onClick={() => restoreStep(step)} disabled={!!savingId} className="inline-flex h-8 items-center gap-1 px-2 text-xs text-slate-600 hover:bg-slate-200"><RotateCcw size={13} /> Khôi phục</button>
              )}
            </div>
          )}
        </div>

        {isAdding && (
          <form onSubmit={(event) => addStep(event, step.id)} className="ml-7 border-l border-primary/40 bg-primary/[0.025] py-2 pl-3 pr-2">
            <label htmlFor={`new-step-${step.id}`} className="block text-xs font-medium text-slate-700">Thêm bước trong “{step.step_name}”</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id={`new-step-${step.id}`} autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setAddingTo(undefined); setNewName(''); } }} placeholder="Nhập tên bước..." className="input-portal min-h-9 min-w-0 flex-1 py-1.5 text-sm" />
              <div className="flex gap-2">
                <button type="submit" disabled={!newName.trim() || !!savingId} className="inline-flex min-h-9 items-center gap-1 bg-primary px-3 text-xs font-medium text-white disabled:opacity-50"><Save size={13} /> Lưu bước</button>
                <button type="button" onClick={() => { setAddingTo(undefined); setNewName(''); }} className="min-h-9 px-2 text-xs text-slate-600 hover:bg-slate-100">Hủy</button>
              </div>
            </div>
          </form>
        )}

        {!isCollapsed && matchingChildren.length > 0 && (
          <ol className="ml-5 border-l border-slate-200 pl-3 sm:ml-7 sm:pl-4">
            {matchingChildren.map((child, index) => renderNode(child, depth + 1, index, childrenMap.get(step.id) || []))}
          </ol>
        )}
      </li>
    );
  };

  const visibleRoots = (visibleChildrenMap.get(null) || []).filter(nodeMatches);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="workflow-manager-title" className="flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:max-h-[90vh] sm:border sm:border-slate-200">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-slate-500"><ClipboardList size={16} aria-hidden="true" /><span className="text-xs font-semibold uppercase tracking-wide">Thiết lập dịch vụ</span></div>
            <h2 id="workflow-manager-title" className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Quy trình điều trị</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">Cấu trúc không giới hạn cấp. Thay đổi mẫu được đồng bộ tới các phiếu điều trị theo liên kết bước.</p>
          </div>
          <button type="button" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Đóng quản lý quy trình"><X size={18} /></button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="border-b border-slate-200 bg-slate-50/60 p-4 sm:border-b-0 sm:border-r sm:p-5">
            <label htmlFor="workflow-service" className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Dịch vụ</label>
            <select id="workflow-service" value={serviceId} onChange={(event) => { setServiceId(event.target.value); setAddingTo(undefined); setEditingId(''); setQuery(''); setNotice(''); setError(''); }} className="mt-2 min-h-10 w-full border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/15">
              <option value="">Chọn dịch vụ</option>
              {activeServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>
            <div className="mt-5 border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cấu trúc hiện tại</p>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-slate-600">Bước đang dùng</dt><dd className="tabular-nums font-medium text-slate-900">{totalActive}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-slate-600">Đã ngừng</dt><dd className="tabular-nums text-slate-500">{totalArchived}</dd></div>
              </dl>
            </div>
            <p className="mt-5 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">Ngừng sử dụng là thao tác lưu trữ, không xóa snapshot lịch sử trên phiếu điều trị.</p>
          </aside>

          <main className="flex min-h-0 flex-col">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="relative w-full sm:max-w-xs">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm trong cây quy trình..." aria-label="Tìm bước trong quy trình" className="h-9 w-full border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} className="h-4 w-4 accent-primary" /> Hiện bước đã ngừng</label>
                <button type="button" disabled={!serviceId || loading || addingTo !== undefined} onClick={() => { setAddingTo(null); setNewName(''); setError(''); }} className="inline-flex min-h-9 items-center gap-1.5 border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Plus size={15} /> Thêm bước chính</button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-6 sm:py-5">
              {error && <div role="alert" className="mb-3 border-l-2 border-red-600 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
              {notice && <div role="status" className="mb-3 border-l-2 border-emerald-600 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</div>}
              {!serviceId ? (
                <div className="flex min-h-52 flex-col items-center justify-center px-4 text-center"><p className="text-sm font-medium text-slate-800">Chưa chọn dịch vụ</p><p className="mt-1 text-sm text-slate-500">Chọn dịch vụ để xem và chỉnh sửa quy trình.</p></div>
              ) : loading ? (
                <div className="space-y-2 py-2" aria-label="Đang tải quy trình"><div className="h-10 animate-pulse bg-slate-100" /><div className="h-10 animate-pulse bg-slate-100" /><div className="h-10 animate-pulse bg-slate-100" /></div>
              ) : (
                <>
                  {addingTo === null && (
                    <form onSubmit={(event) => addStep(event, null)} className="mb-3 border border-primary/30 bg-primary/[0.025] p-3">
                      <label htmlFor="new-root-step" className="block text-xs font-medium text-slate-700">Thêm bước chính</label>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <input id="new-root-step" autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setAddingTo(undefined); setNewName(''); } }} placeholder="Ví dụ: Sản xuất" className="input-portal min-h-9 min-w-0 flex-1 py-1.5 text-sm" />
                        <div className="flex gap-2"><button type="submit" disabled={!newName.trim() || !!savingId} className="inline-flex min-h-9 items-center gap-1 bg-primary px-3 text-xs font-medium text-white disabled:opacity-50"><Save size={13} /> Lưu bước</button><button type="button" onClick={() => { setAddingTo(undefined); setNewName(''); }} className="min-h-9 px-2 text-xs text-slate-600 hover:bg-slate-100">Hủy</button></div>
                      </div>
                    </form>
                  )}
                  {visibleRoots.length ? (
                    <ol className="border-y border-slate-200">
                      {visibleRoots.map((root, index) => renderNode(root, 0, index, childrenMap.get(null) || []))}
                    </ol>
                  ) : (
                    <div className="flex min-h-48 flex-col items-center justify-center border border-dashed border-slate-300 px-4 text-center">
                      <p className="text-sm font-medium text-slate-800">{query ? 'Không tìm thấy bước phù hợp' : 'Dịch vụ chưa có quy trình'}</p>
                      <p className="mt-1 text-sm text-slate-500">{query ? 'Thử từ khóa khác hoặc xóa tìm kiếm.' : 'Thêm bước chính đầu tiên để bắt đầu.'}</p>
                    </div>
                  )}
                </>
              )}
            </div>
            <footer className="flex flex-col gap-2 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs text-slate-500">Đã lưu trực tiếp. Mỗi cấp có thể mở rộng, chỉnh sửa và sắp xếp độc lập.</p>
              <button type="button" onClick={onClose} className="min-h-9 border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Đóng</button>
            </footer>
          </main>
        </div>
      </section>
    </div>
  );
}
