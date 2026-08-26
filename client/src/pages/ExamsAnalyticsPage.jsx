import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Users, Award, Percent, Download, Search, FileText, Monitor, BookOpen, Layers, BarChart2 } from 'lucide-react';
import api from '../api';
import { useToast } from '../context/ToastContext';

export default function ExamsAnalyticsPage() {
    const toast = useToast();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedType, setSelectedType] = useState('ALL');

    useEffect(() => {
        (async () => {
            try {
                const res = await api.get('/exams/analytics/overview');
                setData(res.data);
            } catch (err) {
                toast('Failed to load exam analytics', 'error');
            }
            setLoading(false);
        })();
    }, []);

    const handleExport = () => {
        if (!data || !data.individualExams.length) return;
        
        const headers = ['Exam Title', 'Course Code', 'Exam Type', 'Takers/Participants', 'Avg Score (%)', 'Pass Rate (%)'];
        const rows = data.individualExams.map(ex => [
            `"${ex.title}"`,
            ex.courseCode,
            ex.type,
            ex.participants,
            `${ex.avgScorePercent}%`,
            `${ex.passRate}%`
        ]);

        const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `Classify_exams_analytics_overview.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    if (loading) return <div className="loading-wrap"><div className="spinner" /></div>;
    if (!data) return <div className="empty"><p>No analytics data available.</p></div>;

    const { overall, gradeDistribution, departmentBreakdown, individualExams } = data;

    // Filter exams list
    const filteredExams = individualExams.filter(ex => {
        const matchesSearch = !searchQuery || 
            ex.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
            ex.courseCode.toLowerCase().includes(searchQuery.toLowerCase());
        
        const matchesType = selectedType === 'ALL' || 
            (selectedType === 'CBT' && ex.isCbt) || 
            (selectedType === 'WRITTEN' && !ex.isCbt);

        return matchesSearch && matchesType;
    });

    // Calculate Grade Distribution Percentages
    const totalGrades = Object.values(gradeDistribution).reduce((acc, v) => acc + v, 0);
    const gradePercents = {};
    for (const g in gradeDistribution) {
        gradePercents[g] = totalGrades > 0 ? Math.round((gradeDistribution[g] / totalGrades) * 100) : 0;
    }

    // CBT vs Written split percentages
    const totalTakers = overall.totalTakers || 0;
    const cbtCount = overall.totalCbtExams || 0;
    const writtenCount = overall.totalWrittenExams || 0;
    const totalExams = cbtCount + writtenCount;
    const cbtExamPercent = totalExams > 0 ? Math.round((cbtCount / totalExams) * 100) : 0;
    const writtenExamPercent = totalExams > 0 ? Math.round((writtenCount / totalExams) * 100) : 0;

    return (
        <div className="animate-in" style={{ paddingBottom: 40 }}>
            {/* Navigation Header */}
            <Link to="/exams" className="btn btn-secondary btn-sm mb-20" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ArrowLeft size={14} /> Back to Exams
            </Link>

            <div className="page-header" style={{ marginBottom: 32 }}>
                <div>
                    <h1 className="page-title">Global Exam Analytics</h1>
                    <p className="page-subtitle">Platform-wide statistics for Computer Based Tests and Written Examinations</p>
                </div>
                <button className="btn btn-secondary" onClick={handleExport} disabled={individualExams.length === 0}>
                    <Download size={16} /> Export Overview (CSV)
                </button>
            </div>

            {/* Overall Metrics Cards */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 32 }}>
                {/* --- Student counts --- */}
                <div className="card text-center" style={{ padding: '20px 16px', flex: '0 1 calc(25% - 12px)', minWidth: 180 }}>
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--info-dim)', color: 'var(--info)' }}>
                        <Users size={20} />
                    </div>
                    <div className="text-muted text-08 font-600 mb-4 uppercase">Total Students</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{overall.totalStudents}</div>
                    <div className="text-07 text-muted mt-4">Registered &amp; active</div>
                </div>
                <div className="card text-center" style={{ padding: '20px 16px', flex: '0 1 calc(25% - 12px)', minWidth: 180, border: '1.5px solid var(--accent)' }}>
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                        <Users size={20} />
                    </div>
                    <div className="text-muted text-08 font-600 mb-4 uppercase">Students Who Sat Exam</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{overall.totalUniqueExamStudents}</div>
                    <div className="text-07 text-muted mt-4">Distinct individuals</div>
                </div>
                {/* --- Exam metrics --- */}
                <div className="card text-center" style={{ padding: '20px 16px', flex: '0 1 calc(25% - 12px)', minWidth: 180 }}>
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                        <Layers size={20} />
                    </div>
                    <div className="text-muted text-08 font-600 mb-4 uppercase">Total Exams</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{overall.totalExamsCreated}</div>
                    <div className="text-07 text-muted mt-4">{overall.totalCbtExams} CBT · {overall.totalWrittenExams} Paper</div>
                </div>
                <div className="card text-center" style={{ padding: '20px 16px', flex: '0 1 calc(25% - 12px)', minWidth: 180 }}>
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--success-dim)', color: 'var(--success)' }}>
                        <BookOpen size={20} />
                    </div>
                    <div className="text-muted text-08 font-600 mb-4 uppercase">Total Attempts</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{overall.totalTakers}</div>
                    <div className="text-07 text-muted mt-4">Across all exams</div>
                </div>
                <div className="card text-center" style={{ padding: '20px 16px', flex: '0 1 calc(25% - 12px)', minWidth: 180 }}>
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                        <Award size={20} />
                    </div>
                    <div className="text-muted text-08 font-600 mb-4 uppercase">Avg. Grade Score</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{overall.overallAvgPercent}%</div>
                    <div className="text-07 text-muted mt-4">Platform average</div>
                </div>
                <div className="card text-center" style={{ padding: '20px 16px', flex: '0 1 calc(25% - 12px)', minWidth: 180 }}>
                    <div className="stat-icon m-auto mb-12" style={{ background: 'var(--success-dim)', color: 'var(--success)' }}>
                        <Percent size={20} />
                    </div>
                    <div className="text-muted text-08 font-600 mb-4 uppercase">Overall Pass Rate</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{overall.overallPassRate}%</div>
                    <div className="text-07 text-muted mt-4">Across graded exams</div>
                </div>
            </div>

            {/* Split Visuals Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 32 }}>
                {/* Grade Distribution */}
                <div className="card" style={{ padding: 24 }}>
                    <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Award size={18} color="var(--accent)" /> Grade Distribution
                    </h2>
                    
                    {totalGrades === 0 ? (
                        <p className="text-muted text-center py-20" style={{ fontSize: '0.9rem' }}>No student exam grades recorded yet.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {['A', 'B', 'C', 'D', 'F'].map(g => {
                                const count = gradeDistribution[g] || 0;
                                const percent = gradePercents[g] || 0;
                                let color = 'var(--success)';
                                if (g === 'C') color = 'var(--info)';
                                if (g === 'D') color = 'var(--amber)';
                                if (g === 'F') color = 'var(--danger)';
                                
                                return (
                                    <div key={g}>
                                        <div className="flex items-center justify-between mb-4" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span style={{ width: 24, height: 24, borderRadius: 12, background: color + '1F', color: color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem' }}>{g}</span>
                                                <span>Grade {g}</span>
                                            </span>
                                            <span className="text-muted">{count} students ({percent}%)</span>
                                        </div>
                                        <div style={{ width: '100%', height: 10, background: 'var(--bg-secondary)', borderRadius: 5, overflow: 'hidden' }}>
                                            <div style={{ width: `${percent}%`, height: '100%', background: color, borderRadius: 5 }} />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Exams Structure & Split */}
                <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column' }}>
                    <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Monitor size={18} color="var(--info)" /> Examination System Split
                    </h2>
                    
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                        <div style={{ marginBottom: 28 }}>
                            <div className="flex items-center justify-between mb-6" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                                <span>Exam Type Distribution</span>
                                <span className="text-muted">{totalExams} Total Exams Scheduled</span>
                            </div>
                            
                            <div style={{ width: '100%', height: 20, background: 'var(--bg-secondary)', borderRadius: 10, overflow: 'hidden', display: 'flex' }}>
                                <div style={{ width: `${cbtExamPercent}%`, height: '100%', background: 'var(--accent)', cursor: 'pointer' }} title={`CBT: ${cbtExamPercent}%`} />
                                <div style={{ width: `${writtenExamPercent}%`, height: '100%', background: 'var(--text-muted)', cursor: 'pointer' }} title={`Written: ${writtenExamPercent}%`} />
                            </div>

                            <div className="flex gap-20 mt-12">
                                <div className="flex items-center gap-6" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                                    <span style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--accent)' }} />
                                    <span>CBT Exam ({overall.totalCbtExams} / {cbtExamPercent}%)</span>
                                </div>
                                <div className="flex items-center gap-6" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                                    <span style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--text-muted)' }} />
                                    <span>Written Exam ({overall.totalWrittenExams} / {writtenExamPercent}%)</span>
                                </div>
                            </div>
                        </div>

                        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
                            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: 12 }}>Department Participation Overview</h3>
                            
                            {departmentBreakdown.length === 0 ? (
                                <p className="text-muted" style={{ fontSize: '0.85rem' }}>No department data available.</p>
                            ) : (
                                <div style={{ maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {departmentBreakdown.map(dept => (
                                        <div key={dept.name} className="flex items-center justify-between" style={{ fontSize: '0.82rem' }}>
                                            <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{dept.name}</span>
                                            <div className="flex items-center gap-12 text-muted">
                                                <span>{dept.takers} takes</span>
                                                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{dept.avgScorePercent}% avg</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Exam Performance List/Table Section */}
            <div className="card" style={{ padding: 24 }}>
                <div className="flex items-center justify-between mb-20" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                        <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Individual Exam Performance</h2>
                        <p className="text-muted text-08" style={{ marginTop: 2 }}>Platform-wide course assessment metrics and averages</p>
                    </div>

                    <div className="flex gap-12" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                        {/* Search Input */}
                        <div className="search-input-wrap" style={{ margin: 0, width: 220 }}>
                            <Search className="search-icon" size={14} />
                            <input
                                type="text"
                                placeholder="Search exams..."
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                style={{ padding: '8px 12px 8px 32px', fontSize: '0.85rem' }}
                            />
                        </div>

                        {/* Filter Mode Dropdown */}
                        <select
                            value={selectedType}
                            onChange={e => setSelectedType(e.target.value)}
                            style={{ padding: '7px 12px', fontSize: '0.85rem', width: 140, margin: 0 }}
                        >
                            <option value="ALL">All Types</option>
                            <option value="CBT">Digital (CBT)</option>
                            <option value="WRITTEN">Written (Paper)</option>
                        </select>
                    </div>
                </div>

                {filteredExams.length === 0 ? (
                    <div className="empty text-center py-30">
                        <FileText size={36} className="text-muted mb-12" />
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>No exams match the selected filter criteria.</p>
                    </div>
                ) : (
                    <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                        <table>
                            <thead>
                                <tr>
                                    <th>Exam Title</th>
                                    <th>Course</th>
                                    <th>Assessment Mode</th>
                                    <th className="text-center">Takers</th>
                                    <th className="text-center">Average Score</th>
                                    <th className="text-center">Pass Rate</th>
                                    <th style={{ textAlign: 'right', paddingRight: 20 }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredExams.map(ex => (
                                    <tr key={`${ex.isCbt ? 'cbt' : 'wr'}-${ex.id}`}>
                                        <td>
                                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ex.title}</div>
                                        </td>
                                        <td className="font-mono text-082">{ex.courseCode}</td>
                                        <td>
                                            <span className={`badge ${ex.isCbt ? 'badge-blue' : 'badge-muted'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                {ex.isCbt ? <Monitor size={10} /> : <FileText size={10} />}
                                                {ex.type}
                                            </span>
                                        </td>
                                        <td className="text-center font-bold" style={{ color: 'var(--text-secondary)' }}>
                                            {ex.participants}
                                        </td>
                                        <td className="text-center">
                                            <span style={{ fontWeight: 700, color: ex.avgScorePercent >= 50 ? 'var(--text-primary)' : 'var(--danger)' }}>
                                                {ex.avgScorePercent}%
                                            </span>
                                        </td>
                                        <td className="text-center">
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                                <div className="progress-bg" style={{ width: 50, height: 5, borderRadius: 2, background: 'var(--bg-secondary)', overflow: 'hidden' }}>
                                                    <div className="progress-bar" style={{
                                                        width: `${ex.passRate}%`,
                                                        height: '100%',
                                                        background: ex.passRate >= 50 ? 'var(--accent)' : 'var(--danger)'
                                                    }} />
                                                </div>
                                                <span style={{ fontWeight: 600, fontSize: '0.82rem' }}>{ex.passRate}%</span>
                                            </div>
                                        </td>
                                        <td style={{ textAlign: 'right', paddingRight: 20 }}>
                                            {ex.isCbt ? (
                                                <button 
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => navigate(`/exams/${ex.id}/analytics`)}
                                                    style={{ fontSize: '0.75rem', padding: '6px 12px' }}
                                                >
                                                    <BarChart2 size={12} style={{ marginRight: 4 }} /> View Details
                                                </button>
                                            ) : (
                                                <span className="italic text-muted" style={{ fontSize: '0.75rem' }}>Paper scores</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
