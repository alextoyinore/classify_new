import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Users, Award, Percent, Download, FileText, CheckCircle, XCircle, Search } from 'lucide-react';
import api from '../api';
import { useToast } from '../context/ToastContext';

export default function CbtAnalytics() {
    const { id } = useParams();
    const toast = useToast();
    const [exam, setExam] = useState(null);
    const [attempts, setAttempts] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [selectedDeptId, setSelectedDeptId] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(true);

    // Recalculate/Remark states
    const [recalculating, setRecalculating] = useState(false);
    const [showRemarkModal, setShowRemarkModal] = useState(false);
    const [remarkTarget, setRemarkTarget] = useState(null);
    const [newScore, setNewScore] = useState('');
    const [submittingRemark, setSubmittingRemark] = useState(false);

    const loadResults = async () => {
        try {
            const rRes = await api.get(`/cbt/exams/${id}/results`);
            setAttempts(rRes.data.attempts || []);
        } catch (err) {
            toast('Failed to load results', 'error');
        }
    };

    useEffect(() => {
        (async () => {
            try {
                const [eRes, dRes] = await Promise.all([
                    api.get(`/cbt/exams/${id}`),
                    api.get('/departments')
                ]);
                setExam(eRes.data);
                setDepartments(dRes.data || []);
                await loadResults();
            } catch (err) {
                toast('Failed to load analytics', 'error');
            }
            setLoading(false);
        })();
    }, [id]);

    const handleRecalculate = async () => {
        if (!confirm('Are you sure you want to recalculate scores for all attempts? This will re-grade attempts using current question weights.')) return;
        setRecalculating(true);
        try {
            const { data } = await api.post(`/cbt/exams/${id}/recalculate`, { syncTotalMarks: false });
            toast(`Recalculation complete. Updated ${data.count} attempts.`);
            // Reload exam to get updated totalMarks
            const eRes = await api.get(`/cbt/exams/${id}`);
            setExam(eRes.data);
            await loadResults();
        } catch (err) {
            toast(err.response?.data?.error || 'Failed to recalculate scores', 'error');
        }
        setRecalculating(false);
    };

    const openRemarkModal = (attempt) => {
        setRemarkTarget(attempt);
        setNewScore(attempt.score !== null ? String(attempt.score) : '');
        setShowRemarkModal(true);
    };

    const handleRemarkSubmit = async (e) => {
        e.preventDefault();
        if (!remarkTarget) return;

        const scoreNum = parseFloat(newScore);
        if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > exam.totalMarks) {
            toast(`Please enter a valid score between 0 and ${exam.totalMarks}`, 'error');
            return;
        }

        setSubmittingRemark(true);
        try {
            await api.put(`/cbt/attempts/${remarkTarget.id}/score`, { score: scoreNum });
            toast(`Successfully updated score for ${remarkTarget.student?.firstName} ${remarkTarget.student?.lastName}`);
            setShowRemarkModal(false);
            await loadResults();
        } catch (err) {
            toast(err.response?.data?.error || 'Failed to update score', 'error');
        }
        setSubmittingRemark(false);
    };

    const handleGrantRetake = async (attempt) => {
        const studentName = `${attempt.student?.firstName} ${attempt.student?.lastName}`;
        if (!confirm(`Are you sure you want to grant a retake to ${studentName}?\n\nWarning: Their existing score and answers will be deleted. Once they retake the exam, a 30% penalty will be automatically applied to their new score.`)) return;

        try {
            await api.post(`/cbt/attempts/${attempt.id}/grant-retake`);
            toast(`Successfully granted exam retake to ${studentName}`);
            await loadResults();
        } catch (err) {
            toast(err.response?.data?.error || 'Failed to grant retake', 'error');
        }
    };

    const handleCancelRetake = async (attempt) => {
        const studentName = `${attempt.student?.firstName} ${attempt.student?.lastName}`;
        if (!confirm(`Cancel the retake granted to ${studentName}?\n\nThis will restore their original score and mark the attempt as completed again.`)) return;

        try {
            await api.post(`/cbt/attempts/${attempt.id}/cancel-retake`);
            toast(`Retake cancelled — original score restored for ${studentName}`);
            await loadResults();
        } catch (err) {
            const msg = err.response?.data?.error || 'Failed to cancel retake';
            toast(msg, 'error');
        }
    };

    const filteredAttempts = attempts.filter(a => {
        const matchesDept = !selectedDeptId || a.student?.departmentId === selectedDeptId;
        const fullName = `${a.student?.firstName || ''} ${a.student?.lastName || ''}`.toLowerCase();
        const matric = (a.student?.matricNumber || '').toLowerCase();
        const matchesSearch = !searchQuery || fullName.includes(searchQuery.toLowerCase()) || matric.includes(searchQuery.toLowerCase());
        return matchesDept && matchesSearch;
    });

    const handleExport = () => {
        if (!filteredAttempts.length) return;
        const headers = ['Name', 'Matric Number', 'Department', 'Score', 'Percentage', 'Status', 'Submitted At'];
        const rows = filteredAttempts.map(a => [
            `"${a.student?.firstName} ${a.student?.lastName}"`,
            a.student?.matricNumber,
            `"${a.student?.department?.name || 'N/A'}"`,
            a.score,
            `${a.percentage}%`,
            a.isPassed ? 'PASSED' : 'FAILED',
            `"${new Date(a.submittedAt).toLocaleString()}"`
        ]);

        const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `${exam?.title}_results.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    if (loading) return <div className="loading-wrap"><div className="spinner" /></div>;
    if (!exam) return <div className="empty"><p>Exam not found.</p></div>;

    const totalParticipants = attempts.length;
    const completedAttempts = attempts.filter(a => a.isCompleted);
    const passedCount = completedAttempts.filter(a => a.isPassed).length;
    const passRate = completedAttempts.length > 0 ? Math.round((passedCount / completedAttempts.length) * 100) : 0;
    const avgPercentage = completedAttempts.length > 0 ? (completedAttempts.reduce((acc, a) => acc + (a.percentage || 0), 0) / completedAttempts.length).toFixed(1) : 0;

    return (
        <div className="animate-in">
            <Link to="/exams" className="btn btn-secondary btn-sm mb-20">
                <ArrowLeft size={14} /> Back to Exams
            </Link>

            <div className="page-header" style={{ marginBottom: 32 }}>
                <div>
                    <h1 className="page-title">{exam.title}</h1>
                    <p className="page-subtitle">{exam.course?.code} — Examination Result Analytics</p>
                </div>
                <div className="flex gap-12">
                    <button className="btn btn-amber" onClick={handleRecalculate} disabled={recalculating || attempts.length === 0}>
                        <Award size={16} /> {recalculating ? 'Recalculating...' : 'Recalculate Scores'}
                    </button>
                    <button className="btn btn-secondary" onClick={handleExport} disabled={filteredAttempts.length === 0}>
                        <Download size={16} /> Export Results (CSV)
                    </button>
                </div>
            </div>

            <div className="grid grid-3 mb-32" style={{ gap: 20 }}>
                <div className="card text-center">
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--info-dim)', color: 'var(--info)' }}>
                        <Users size={20} />
                    </div>
                    <div className="text-muted text-085 font-600 mb-4 uppercase">Participants</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{totalParticipants}</div>
                </div>
                <div className="card text-center">
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                        <Percent size={20} />
                    </div>
                    <div className="text-muted text-085 font-600 mb-4 uppercase">Pass Rate</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{passRate}%</div>
                </div>
                <div className="card text-center">
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                        <Award size={20} />
                    </div>
                    <div className="text-muted text-085 font-600 mb-4 uppercase">Avg. Score</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800 }}>{avgPercentage}%</div>
                </div>
            </div>

            {/* Filter Bar */}
            <div className="card mb-32" style={{ padding: 16 }}>
                <div className="search-bar" style={{ marginBottom: 0, gap: 16, alignItems: 'center' }}>
                    <div className="search-input-wrap" style={{ flex: '1 1 320px', maxWidth: '420px' }}>
                        <Search className="search-icon" size={16} />
                        <input
                            type="text"
                            placeholder="Search by name or matric number..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                        />
                    </div>
                    <select
                        value={selectedDeptId}
                        onChange={e => setSelectedDeptId(e.target.value)}
                        style={{ width: 'auto', minWidth: 180 }}
                    >
                        <option value="">All Departments</option>
                        {departments.map(d => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                    </select>
                    {(selectedDeptId || searchQuery) && (
                        <button 
                            type="button" 
                            className="btn btn-secondary" 
                            onClick={() => { setSelectedDeptId(''); setSearchQuery(''); }}
                        >
                            Reset Filters
                        </button>
                    )}
                </div>
            </div>

            <div className="flex items-center justify-between mb-20">
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Student Results</h2>
                <span className="badge badge-muted">
                    {filteredAttempts.length !== attempts.length ? `${filteredAttempts.length} of ${attempts.length} Records` : `${attempts.length} Records`}
                </span>
            </div>

            {attempts.length === 0 ? (
                <div className="card empty py-40">
                    <FileText size={48} />
                    <p>No student has completed this exam yet.</p>
                </div>
            ) : filteredAttempts.length === 0 ? (
                <div className="card empty py-40">
                    <FileText size={48} />
                    <p>No students match the selected filters.</p>
                </div>
            ) : (
                <div className="table-wrap card" style={{ padding: 0 }}>
                    <table>
                        <thead>
                            <tr>
                                <th>Student Name</th>
                                <th>Matric Number</th>
                                <th>Department</th>
                                <th>Score</th>
                                <th>Percentage</th>
                                <th>Status</th>
                                <th>Submitted At</th>
                                <th style={{ textAlign: 'right', paddingRight: 24 }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredAttempts.map(a => (
                                <tr key={a.id}>
                                    <td>
                                        <div className="font-600 flex items-center gap-6" style={{ flexWrap: 'wrap' }}>
                                            <Link
                                                to={`/students/${a.student?.id}`}
                                                style={{ color: 'inherit', textDecoration: 'none', borderBottom: '1px dashed var(--text-muted)' }}
                                                onMouseEnter={e => e.currentTarget.style.color = 'var(--accent)'}
                                                onMouseLeave={e => e.currentTarget.style.color = 'inherit'}
                                            >
                                                {a.student?.firstName} {a.student?.lastName}
                                            </Link>
                                            {a.isRetake && (
                                                <span className="badge badge-amber" style={{ fontSize: '0.7rem', padding: '2px 6px' }}>
                                                    Retake (30% Penalty)
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="font-mono text-082 text-muted">{a.student?.matricNumber}</td>
                                    <td className="text-085 text-muted">{a.student?.department?.name || '—'}</td>
                                    <td className="font-700">
                                        {a.isCompleted ? `${a.score} / ${exam.totalMarks}` : `— / ${exam.totalMarks}`}
                                    </td>
                                    <td>
                                        {a.isCompleted ? (
                                            <div className="flex items-center gap-8">
                                                <div className="progress-bg" style={{ width: 60, height: 6, borderRadius: 3, background: 'var(--bg-secondary)' }}>
                                                    <div className="progress-bar" style={{
                                                        width: `${a.percentage}%`,
                                                        height: '100%',
                                                        borderRadius: 3,
                                                        background: a.isPassed ? 'var(--accent)' : 'var(--danger)'
                                                    }} />
                                                </div>
                                                <span className="font-600">{a.percentage}%</span>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-8 text-muted">
                                                <div className="progress-bg" style={{ width: 60, height: 6, borderRadius: 3, background: 'var(--bg-secondary)' }} />
                                                <span className="font-600">—</span>
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        {a.isCompleted ? (
                                            <span className={`badge ${a.isPassed ? 'badge-green' : 'badge-red'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                {a.isPassed ? <CheckCircle size={10} /> : <XCircle size={10} />}
                                                {a.isPassed ? 'PASSED' : 'FAILED'}
                                            </span>
                                        ) : a.isRetake ? (
                                            <span className="badge badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                Retake Granted
                                            </span>
                                        ) : (
                                            <span className="badge badge-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                In Progress
                                            </span>
                                        )}
                                    </td>
                                    <td className="text-muted text-082">
                                        {a.isCompleted && a.submittedAt ? (
                                            `${new Date(a.submittedAt).toLocaleDateString()} ${new Date(a.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                        ) : a.isRetake ? (
                                            <span className="italic">Awaiting Retake</span>
                                        ) : (
                                            <span className="italic">In Progress</span>
                                        )}
                                    </td>
                                    <td style={{ textAlign: 'right', paddingRight: 24 }}>
                                        {a.isCompleted ? (
                                            <div className="flex gap-8 justify-end">
                                                <button 
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => openRemarkModal(a)}
                                                    style={{ fontSize: '0.75rem', padding: '6px 12px' }}
                                                >
                                                    Remark
                                                </button>
                                                <button 
                                                    type="button"
                                                    className="btn btn-amber btn-sm"
                                                    onClick={() => handleGrantRetake(a)}
                                                    style={{ fontSize: '0.75rem', padding: '6px 12px' }}
                                                >
                                                    Grant Retake
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex gap-8 justify-end">
                                                {a.isRetake && !a.isCompleted && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-danger btn-sm"
                                                        onClick={() => handleCancelRetake(a)}
                                                        style={{ fontSize: '0.75rem', padding: '6px 12px' }}
                                                        title="Cancel this retake and restore the student's original score"
                                                    >
                                                        Cancel Retake
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    disabled
                                                    style={{ fontSize: '0.75rem', padding: '6px 12px', opacity: 0.5 }}
                                                >
                                                    {a.isRetake ? 'Retake Granted' : 'In Progress'}
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Manual Remark Modal */}
            {showRemarkModal && remarkTarget && (
                <div className="modal-backdrop" onClick={() => setShowRemarkModal(false)}>
                    <div className="modal" style={{ maxWidth: 450 }} onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <span className="modal-title">Manual Score Override</span>
                            <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setShowRemarkModal(false)}>
                                <XCircle size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleRemarkSubmit}>
                            <div className="modal-body">
                                <div style={{ marginBottom: 16 }}>
                                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Student</label>
                                    <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                                        {remarkTarget.student?.firstName} {remarkTarget.student?.lastName}
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                                        Matric Number: {remarkTarget.student?.matricNumber}
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Override Score (out of {exam.totalMarks})</label>
                                    <input
                                        type="number"
                                        required
                                        min={0}
                                        max={exam.totalMarks}
                                        step={0.1}
                                        value={newScore}
                                        onChange={e => setNewScore(e.target.value)}
                                        style={{ width: '100%', padding: '10px' }}
                                        placeholder="e.g. 75"
                                        autoFocus
                                    />
                                    {remarkTarget?.isRetake && (
                                        <p style={{ fontSize: '0.8rem', color: 'var(--danger)', marginTop: 6, fontWeight: 600 }}>
                                            ⚠️ This attempt is a Retake. A 30% score reduction penalty will be automatically applied to the override score.
                                        </p>
                                    )}
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6 }}>
                                        Entering a new score will automatically recalculate the student's percentage and pass/fail status based on the passing mark of {exam.passMark}%.
                                    </p>
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowRemarkModal(false)} disabled={submittingRemark}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={submittingRemark}>
                                    {submittingRemark ? 'Saving...' : 'Save Override'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
