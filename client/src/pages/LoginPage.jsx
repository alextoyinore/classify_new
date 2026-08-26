import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Eye, EyeOff, ChevronDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api from '../api';

const LEVELS = [100, 200, 300, 400, 500, 600, 700];

export default function LoginPage() {
    const { login } = useAuth();
    const toast = useToast();
    const navigate = useNavigate();

    const [isSignup, setIsSignup] = useState(false);

    const [form, setForm] = useState({
        identifier: '',
        password: '',
        fullName: '',
        facultyId: '',
        departmentId: '',
        level: '',
    });
    const [showPw, setShowPw] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Faculty / Department data
    const [faculties, setFaculties] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [loadingFaculties, setLoadingFaculties] = useState(false);
    const [loadingDepts, setLoadingDepts] = useState(false);

    // Fetch faculties when signup view opens
    useEffect(() => {
        if (!isSignup) return;
        setLoadingFaculties(true);
        api.get('/faculties')
            .then(res => setFaculties(res.data || []))
            .catch(() => setFaculties([]))
            .finally(() => setLoadingFaculties(false));
    }, [isSignup]);

    // Fetch departments when a faculty is selected
    useEffect(() => {
        if (!form.facultyId) {
            setDepartments([]);
            setForm(f => ({ ...f, departmentId: '' }));
            return;
        }
        setLoadingDepts(true);
        api.get(`/departments?facultyId=${form.facultyId}`)
            .then(res => setDepartments(res.data || []))
            .catch(() => setDepartments([]))
            .finally(() => setLoadingDepts(false));
    }, [form.facultyId]);

    const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            if (isSignup) {
                const res = await api.post('/auth/register', {
                    password: form.password,
                    fullName: form.fullName,
                    identifier: form.identifier,
                    facultyId: form.facultyId || undefined,
                    departmentId: form.departmentId || undefined,
                    level: form.level ? Number(form.level) : undefined,
                });
                const { autoEnrolled } = res.data;
                const enrollMsg = autoEnrolled > 0
                    ? ` Auto-enrolled in ${autoEnrolled} course${autoEnrolled !== 1 ? 's' : ''}.`
                    : '';
                toast(`Registration successful!${enrollMsg} Please sign in.`);
                setIsSignup(false);
                setForm(f => ({ ...f, password: '', fullName: '', facultyId: '', departmentId: '', level: '' }));
            } else {
                await login(form.identifier, form.password);
                toast('Welcome back!');
                navigate('/dashboard');
            }
        } catch (err) {
            setError(err.response?.data?.error || 'Action failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-page">
            <div className={`login-card ${isSignup ? 'signup-mode' : ''}`}>
                <div className="login-logo">
                    <GraduationCap size={40} className="text-accent" />
                    <span>Classify</span>
                </div>
                <h1 className="login-title">{isSignup ? 'Create Account' : 'Welcome Back'}</h1>
                <p className="login-subtitle">
                    {isSignup ? 'Register as a student in seconds' : 'Sign in to access your portal'}
                </p>

                <form onSubmit={handleSubmit} className="login-form">
                    {error && <div className="error-msg">{error}</div>}

                    {isSignup ? (
                        <div className="signup-two-col">
                            {/* ── LEFT COLUMN ── */}
                            <div className="signup-col">
                                <p className="signup-col-label">Account Details</p>

                                <div className="form-group">
                                    <label htmlFor="su-fullname">Full Name</label>
                                    <input
                                        id="su-fullname"
                                        placeholder="John Doe"
                                        value={form.fullName}
                                        onChange={e => set('fullName', e.target.value)}
                                        required
                                        autoFocus
                                    />
                                </div>

                                <div className="form-group">
                                    <label htmlFor="su-identifier">Email or Matric Number</label>
                                    <input
                                        id="su-identifier"
                                        placeholder="name@uni.edu or CSC/21/001"
                                        value={form.identifier}
                                        onChange={e => set('identifier', e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label htmlFor="su-password">Password</label>
                                    <div style={{ position: 'relative' }}>
                                        <input
                                            id="su-password"
                                            type={showPw ? 'text' : 'password'}
                                            placeholder="Min. 6 characters"
                                            value={form.password}
                                            onChange={e => set('password', e.target.value)}
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPw(v => !v)}
                                            className="pw-toggle"
                                            style={{
                                                position: 'absolute',
                                                right: 12,
                                                top: '50%',
                                                transform: 'translateY(-50%)',
                                                background: 'none',
                                                color: 'var(--text-muted)',
                                            }}
                                        >
                                            {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* ── DIVIDER ── */}
                            <div className="signup-col-divider" />

                            {/* ── RIGHT COLUMN ── */}
                            <div className="signup-col">
                                <p className="signup-col-label">Academic Info</p>

                                <div className="form-group">
                                    <label htmlFor="su-faculty">Faculty</label>
                                    <div className="select-wrap">
                                        <select
                                            id="su-faculty"
                                            value={form.facultyId}
                                            onChange={e => set('facultyId', e.target.value)}
                                            disabled={loadingFaculties}
                                        >
                                            <option value="">
                                                {loadingFaculties ? 'Loading…' : '— Select Faculty —'}
                                            </option>
                                            {faculties.map(f => (
                                                <option key={f.id} value={f.id}>{f.name}</option>
                                            ))}
                                        </select>
                                        <ChevronDown size={16} className="select-chevron" />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label htmlFor="su-dept">Department</label>
                                    <div className="select-wrap">
                                        <select
                                            id="su-dept"
                                            value={form.departmentId}
                                            onChange={e => set('departmentId', e.target.value)}
                                            disabled={!form.facultyId || loadingDepts}
                                        >
                                            <option value="">
                                                {!form.facultyId
                                                    ? '— Select Faculty first —'
                                                    : loadingDepts
                                                        ? 'Loading…'
                                                        : departments.length === 0
                                                            ? 'No departments found'
                                                            : '— Select Department —'}
                                            </option>
                                            {departments.map(d => (
                                                <option key={d.id} value={d.id}>{d.name}</option>
                                            ))}
                                        </select>
                                        <ChevronDown size={16} className="select-chevron" />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label htmlFor="su-level">Level</label>
                                    <div className="select-wrap">
                                        <select
                                            id="su-level"
                                            value={form.level}
                                            onChange={e => set('level', e.target.value)}
                                        >
                                            <option value="">— Select Level —</option>
                                            {LEVELS.map(l => (
                                                <option key={l} value={l}>{l} Level</option>
                                            ))}
                                        </select>
                                        <ChevronDown size={16} className="select-chevron" />
                                    </div>
                                </div>

                                <p className="signup-auto-enroll-hint">
                                    If your department &amp; level have assigned courses, you'll be automatically enrolled when you sign in.
                                </p>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="form-group">
                                <label htmlFor="li-identifier">Email or Matric Number</label>
                                <input
                                    id="li-identifier"
                                    placeholder="name@uni.edu or CSC/21/001"
                                    value={form.identifier}
                                    onChange={e => set('identifier', e.target.value)}
                                    required
                                    autoFocus
                                />
                            </div>

                            <div className="form-group">
                                <label htmlFor="li-password">Password</label>
                                <div style={{ position: 'relative' }}>
                                    <input
                                        id="li-password"
                                        type={showPw ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        value={form.password}
                                        onChange={e => set('password', e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPw(v => !v)}
                                        className="pw-toggle"
                                        style={{
                                            position: 'absolute',
                                            right: 12,
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            background: 'none',
                                            color: 'var(--text-muted)',
                                        }}
                                    >
                                        {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                                    </button>
                                </div>
                            </div>
                        </>
                    )}

                    <button
                        type="submit"
                        className="btn btn-primary w-full mt-8"
                        disabled={loading}
                        style={{ marginTop: isSignup ? 20 : undefined }}
                    >
                        {loading ? 'Processing…' : isSignup ? 'Create Account' : 'Sign In'}
                    </button>
                </form>

                <div className="signup-switch">
                    <span>{isSignup ? 'Already have an account?' : "Don't have an account?"}</span>
                    <button
                        type="button"
                        onClick={() => {
                            setIsSignup(!isSignup);
                            setError('');
                        }}
                    >
                        {isSignup ? 'Sign In' : 'Sign Up as Student'}
                    </button>
                </div>

                <p className="login-footer">
                    Classify — Lightweight campus management
                </p>
            </div>
        </div>
    );
}
