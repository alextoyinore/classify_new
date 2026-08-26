import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import fs from 'fs';
import { join } from 'path';
import { prisma } from '../lib/prisma.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { readSettings } from './settings.js';
import { UPLOADS_DIR } from '../lib/paths.js';

const router = Router();
router.use(authenticate);

const computeGrade = (score, total) => {
    const pct = (score / total) * 100;
    if (pct >= 70) return 'A';
    if (pct >= 60) return 'B';
    if (pct >= 50) return 'C';
    if (pct >= 45) return 'D';
    return 'F';
};

// GET /api/exams?courseId=&semesterId=
router.get('/', async (req, res, next) => {
    try {
        const { courseId, semesterId } = req.query;

        let enrolledCourseIds = [];
        if (req.user.role === 'STUDENT' && req.user.student) {
            const enrollments = await prisma.enrollment.findMany({
                where: { studentId: req.user.student.id },
                select: { courseId: true }
            });
            enrolledCourseIds = enrollments.map(e => e.courseId);
        }

        let finalCourseFilter = courseId || undefined;
        if (req.user.role === 'STUDENT') {
            if (courseId) {
                finalCourseFilter = enrolledCourseIds.includes(courseId) ? courseId : 'non-existent-id';
            } else {
                finalCourseFilter = { in: enrolledCourseIds };
            }
        }

        const where = {
            isArchived: false,
            deletionScheduledAt: null,
            ...(finalCourseFilter && { courseId: finalCourseFilter }),
            ...(semesterId && { semesterId }),
        };

        const [written, cbt] = await Promise.all([
            prisma.exam.findMany({
                where,
                include: {
                    course: { select: { code: true, title: true } },
                    semester: { select: { name: true, session: { select: { title: true } } } },
                    _count: { select: { scores: true } },
                },
                orderBy: { createdAt: 'desc' },
            }),
            prisma.cbtExam.findMany({
                where: {
                    ...where,
                    // For instructors/admins, show all. For students, only published.
                    ...(req.user.role === 'STUDENT' && { isPublished: true })
                },
                include: {
                    course: { select: { code: true, title: true } },
                    semester: { select: { name: true, session: { select: { title: true } } } },
                    _count: { select: { attempts: true } },
                },
                orderBy: { createdAt: 'desc' },
            })
        ]);

        // Normalize and merge
        const unified = [
            ...written.map(e => ({ ...e, type: e.type || 'WRITTEN', isCbt: false })),
            ...cbt.map(e => ({ ...e, type: e.mode || 'CBT', isCbt: true }))
        ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        res.json({ data: unified });
    } catch (err) { next(err); }
});

// GET /api/exams/analytics/overview
router.get('/analytics/overview', requireRole('ADMIN', 'INSTRUCTOR'), async (req, res, next) => {
    try {
        const totalStudents = await prisma.student.count({ where: { isActive: true } });

        const written = await prisma.exam.findMany({
            where: { isArchived: false, deletionScheduledAt: null },
            include: {
                course: { select: { code: true } },
                scores: {
                    include: {
                        student: {
                            select: {
                                department: { select: { name: true } }
                            }
                        }
                    }
                }
            }
        });

        const cbt = await prisma.cbtExam.findMany({
            where: { isArchived: false, deletionScheduledAt: null },
            include: {
                course: { select: { code: true } },
                attempts: {
                    include: {
                        student: {
                            select: {
                                department: { select: { name: true } }
                            }
                        }
                    }
                }
            }
        });

        // Compile metrics
        let totalWrittenTakers = 0;
        let totalCbtTakers = 0;
        let totalGradedWritten = 0;
        let totalGradedCbt = 0;
        let sumWrittenPercent = 0;
        let sumCbtPercent = 0;
        let passedWritten = 0;
        let passedCbt = 0;

        const uniqueExamStudentIds = new Set(); // tracks distinct students who took any exam
        const grades = { A: 0, B: 0, C: 0, D: 0, F: 0 };
        const depts = {};
        const examsList = [];

        const computeGradeLocal = (score, total) => {
            const pct = (score / total) * 100;
            if (pct >= 70) return 'A';
            if (pct >= 60) return 'B';
            if (pct >= 50) return 'C';
            if (pct >= 45) return 'D';
            return 'F';
        };

        // Process written exams
        for (const ex of written) {
            let exTakers = ex.scores.length;
            let exGraded = 0;
            let exSumPct = 0;
            let exPassed = 0;

            for (const sc of ex.scores) {
                const pct = (sc.score / ex.totalMarks) * 100;
                const grade = sc.grade || computeGradeLocal(sc.score, ex.totalMarks);
                
                totalWrittenTakers++;
                totalGradedWritten++;
                sumWrittenPercent += pct;
                if (grade !== 'F') passedWritten++;
                if (sc.studentId) uniqueExamStudentIds.add(sc.studentId);
                
                grades[grade] = (grades[grade] || 0) + 1;

                const deptName = sc.student?.department?.name || 'General/Unknown';
                if (!depts[deptName]) {
                    depts[deptName] = { takers: 0, gradedCount: 0, sumPercent: 0 };
                }
                depts[deptName].takers++;
                depts[deptName].gradedCount++;
                depts[deptName].sumPercent += pct;

                exGraded++;
                exSumPct += pct;
                if (grade !== 'F') exPassed++;
            }

            examsList.push({
                id: ex.id,
                title: ex.title,
                courseCode: ex.course?.code || 'N/A',
                type: ex.type || 'WRITTEN',
                isCbt: false,
                participants: exTakers,
                avgScorePercent: exGraded > 0 ? parseFloat((exSumPct / exGraded).toFixed(1)) : 0,
                passRate: exGraded > 0 ? parseFloat(((exPassed / exGraded) * 100).toFixed(1)) : 0,
                createdAt: ex.createdAt
            });
        }

        // Process CBT exams
        for (const ex of cbt) {
            let exTakers = ex.attempts.length;
            let exGraded = 0;
            let exSumPct = 0;
            let exPassed = 0;

            for (const att of ex.attempts) {
                totalCbtTakers++;
                if (att.studentId) uniqueExamStudentIds.add(att.studentId);
                
                const deptName = att.student?.department?.name || 'General/Unknown';
                if (!depts[deptName]) {
                    depts[deptName] = { takers: 0, gradedCount: 0, sumPercent: 0 };
                }
                depts[deptName].takers++;

                if (att.percentage !== null) {
                    totalGradedCbt++;
                    sumCbtPercent += att.percentage;
                    
                    const isPassed = att.isPassed ?? (att.percentage >= ex.passMark);
                    if (isPassed) passedCbt++;

                    const grade = computeGradeLocal(att.percentage, 100);
                    grades[grade] = (grades[grade] || 0) + 1;

                    depts[deptName].gradedCount++;
                    depts[deptName].sumPercent += att.percentage;

                    exGraded++;
                    exSumPct += att.percentage;
                    if (isPassed) exPassed++;
                }
            }

            examsList.push({
                id: ex.id,
                title: ex.title,
                courseCode: ex.course?.code || 'N/A',
                type: ex.mode || 'CBT',
                isCbt: true,
                participants: exTakers,
                avgScorePercent: exGraded > 0 ? parseFloat((exSumPct / exGraded).toFixed(1)) : 0,
                passRate: exGraded > 0 ? parseFloat(((exPassed / exGraded) * 100).toFixed(1)) : 0,
                createdAt: ex.createdAt
            });
        }

        const totalTakers = totalWrittenTakers + totalCbtTakers;
        const totalGraded = totalGradedWritten + totalGradedCbt;
        const overallAvgPercent = totalGraded > 0 ? parseFloat(((sumWrittenPercent + sumCbtPercent) / totalGraded).toFixed(1)) : 0;
        const overallPassRate = totalGraded > 0 ? parseFloat((((passedWritten + passedCbt) / totalGraded) * 100).toFixed(1)) : 0;

        const departmentsList = Object.entries(depts).map(([name, data]) => ({
            name,
            takers: data.takers,
            avgScorePercent: data.gradedCount > 0 ? parseFloat((data.sumPercent / data.gradedCount).toFixed(1)) : 0
        }));

        res.json({
            overall: {
                totalStudents,
                totalUniqueExamStudents: uniqueExamStudentIds.size,
                totalExamsCreated: written.length + cbt.length,
                totalWrittenExams: written.length,
                totalCbtExams: cbt.length,
                totalTakers,
                overallAvgPercent,
                overallPassRate
            },
            gradeDistribution: grades,
            departmentBreakdown: departmentsList,
            individualExams: examsList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        });
    } catch (err) { next(err); }
});

// GET /api/exams/:id
router.get('/:id', async (req, res, next) => {
    try {
        const exam = await prisma.exam.findUnique({
            where: { id: req.params.id },
            include: { course: true, semester: { include: { session: true } }, scores: { include: { student: { select: { firstName: true, lastName: true, matricNumber: true } } } } },
        });
        if (!exam) return res.status(404).json({ error: 'Exam not found' });
        res.json({ exam });
    } catch (err) { next(err); }
});

// POST /api/exams
router.post('/', requireRole('ADMIN', 'INSTRUCTOR'), async (req, res, next) => {
    try {
        const {
            courseId, semesterId, title, type, examDate, totalMarks,
            topicIds, numQuestions, category, instructions,
            durationMinutes, passMark, startWindow, endWindow, allowReview
        } = req.body;

        if (!courseId || !semesterId || !title)
            return res.status(400).json({ error: 'courseId, semesterId, and title are required' });

        if (type === 'CBT') {
            // Create a CbtExam instead
            const exam = await prisma.cbtExam.create({
                data: {
                    courseId, semesterId, title, mode: 'CBT',
                    category: category || 'EXAM',
                    instructions: instructions || '',
                    durationMinutes: Number(durationMinutes) || 60,
                    totalMarks: Number(totalMarks) || 100,
                    passMark: Number(passMark) || 50,
                    startWindow: startWindow ? new Date(startWindow) : null,
                    endWindow: endWindow ? new Date(endWindow) : null,
                    allowReview: allowReview ?? true,
                    topicIds: topicIds || [],
                    numQuestions: Number(numQuestions) || 0,
                }
            });

            // Initial pooling if settings provided
            if (topicIds?.length > 0 && numQuestions > 0) {
                const pool = await prisma.cbtQuestion.findMany({
                    where: { courseId, topicId: { in: topicIds }, isActive: true },
                    select: { id: true }
                });
                const shuffled = pool.sort(() => 0.5 - Math.random());
                const finalQuestionIds = shuffled.slice(0, Number(numQuestions)).map(q => q.id);
                await prisma.cbtExamQuestion.createMany({
                    data: finalQuestionIds.map((qId, idx) => ({ examId: exam.id, questionId: qId, order: idx + 1 })),
                });
            }

            return res.status(201).json({ exam });
        }

        const exam = await prisma.exam.create({
            data: { courseId, semesterId, title, type: type || 'WRITTEN', examDate: examDate ? new Date(examDate) : null, totalMarks: Number(totalMarks) || 100 },
        });
        res.status(201).json({ exam });
    } catch (err) { next(err); }
});

// PUT /api/exams/:id
router.put('/:id', requireRole('ADMIN', 'INSTRUCTOR'), async (req, res, next) => {
    try {
        const { title, type, examDate, totalMarks } = req.body;
        const exam = await prisma.exam.update({
            where: { id: req.params.id },
            data: { title, type, examDate: examDate ? new Date(examDate) : undefined, totalMarks: totalMarks ? Number(totalMarks) : undefined },
        });
        res.json({ exam });
    } catch (err) { next(err); }
});

// DELETE /api/exams/:id
router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
    try {
        const { password, type } = req.body; // type: 'archive' | 'full'
        if (!password) return res.status(400).json({ error: 'Password required' });

        // Verify Admin Password
        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        const isValid = await bcrypt.compare(password, user.password);
        if (!isValid) return res.status(403).json({ error: 'Invalid password' });

        const settings = readSettings();
        const graceDays = settings.examDeletionGraceDays || 3;

        if (type === 'archive') {
            await prisma.exam.update({
                where: { id: req.params.id },
                data: { isArchived: true }
            });
            return res.json({ message: 'Exam removed from schedule' });
        } else {
            // Schedule for deletion
            const scheduledAt = new Date(Date.now() + graceDays * 24 * 60 * 60 * 1000);
            await prisma.exam.update({
                where: { id: req.params.id },
                data: {
                    isArchived: true,
                    deletionScheduledAt: scheduledAt
                }
            });
            return res.json({ message: `Exam scheduled for permanent deletion in ${graceDays} days` });
        }
    } catch (err) { next(err); }
});

// GET /api/exams/pending-deletions
router.get('/pending/deletions', requireRole('ADMIN', 'INSTRUCTOR'), async (req, res, next) => {
    try {
        const now = new Date();
        const [written, cbt] = await Promise.all([
            prisma.exam.findMany({
                where: { deletionScheduledAt: { lte: now } },
                include: { course: { select: { code: true, title: true } } }
            }),
            prisma.cbtExam.findMany({
                where: { deletionScheduledAt: { lte: now } },
                include: { course: { select: { code: true, title: true } } }
            })
        ]);

        const unified = [
            ...written.map(e => ({ ...e, isCbt: false })),
            ...cbt.map(e => ({ ...e, isCbt: true }))
        ];
        res.json({ data: unified });
    } catch (err) { next(err); }
});

// POST /api/exams/:id/final-delete
router.post('/:id/final-delete', requireRole('ADMIN'), async (req, res, next) => {
    try {
        const { isCbt } = req.body;
        const id = req.params.id;

        if (isCbt) {
            await prisma.$transaction([
                prisma.cbtAnswer.deleteMany({ where: { attempt: { examId: id } } }),
                prisma.cbtAttempt.deleteMany({ where: { examId: id } }),
                prisma.cbtExamQuestion.deleteMany({ where: { examId: id } }),
                prisma.cbtExam.delete({ where: { id } })
            ]);
        } else {
            await prisma.$transaction([
                prisma.score.deleteMany({ where: { examId: id } }),
                prisma.exam.delete({ where: { id } })
            ]);
        }
        res.json({ message: 'Exam permanently deleted' });
    } catch (err) { next(err); }
});

// POST /api/exams/:id/scores — bulk upsert scores
router.post('/:id/scores', requireRole('ADMIN', 'INSTRUCTOR'), async (req, res, next) => {
    try {
        const { scores } = req.body; // [{ studentId, score, remark }]
        const exam = await prisma.exam.findUnique({ where: { id: req.params.id } });
        if (!exam) return res.status(404).json({ error: 'Exam not found' });

        const results = await Promise.all(
            scores.map(s => {
                const grade = computeGrade(s.score, exam.totalMarks);
                return prisma.score.upsert({
                    where: { examId_studentId: { examId: req.params.id, studentId: s.studentId } },
                    create: { examId: req.params.id, studentId: s.studentId, score: s.score, grade, remark: s.remark },
                    update: { score: s.score, grade, remark: s.remark },
                });
            })
        );
        res.json({ saved: results.length });
    } catch (err) { next(err); }
});

// GET /api/exams/:id/results
router.get('/:id/results', async (req, res, next) => {
    try {
        if (req.user.role === 'STUDENT') {
            const attempt = await prisma.score.findUnique({
                where: { examId_studentId: { examId: req.params.id, studentId: req.user.student?.id } },
            });
            return res.json({ score: attempt });
        }
        const scores = await prisma.score.findMany({
            where: { examId: req.params.id },
            include: { student: { select: { firstName: true, lastName: true, matricNumber: true } } },
            orderBy: { score: 'desc' },
        });
        res.json({ scores });
    } catch (err) { next(err); }
});

export default router;

// ─── Exam Materials ────────────────────────────────────────────────────────────

const matDir = join(UPLOADS_DIR, 'exam-materials');
if (!fs.existsSync(matDir)) fs.mkdirSync(matDir, { recursive: true });

const matStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, matDir),
    filename: (_req, file, cb) => {
        const ext = file.originalname.split('.').pop();
        cb(null, `mat-${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`);
    },
});

const matUpload = multer({
    storage: matStorage,
    limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
    fileFilter: (_req, file, cb) => {
        const ok = [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'text/plain',
        ];
        if (ok.includes(file.mimetype) || file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only PDF, Word, Excel, PowerPoint, plain text, and images are allowed.'));
        }
    },
});

// GET /api/exams/materials?examId=&cbtExamId=&courseId=
router.get('/materials', async (req, res, next) => {
    try {
        const { examId, cbtExamId, courseId } = req.query;
        if (!examId && !cbtExamId && !courseId) {
            return res.status(400).json({ error: 'examId, cbtExamId, or courseId required' });
        }
        const materials = await prisma.examMaterial.findMany({
            where: {
                ...(examId ? { examId } : {}),
                ...(cbtExamId ? { cbtExamId } : {}),
                ...(courseId ? {
                    OR: [
                        { exam: { courseId } },
                        { cbtExam: { courseId } }
                    ]
                } : {})
            },
            include: {
                uploadedBy: { select: { role: true, instructor: { select: { firstName: true, lastName: true } }, admin: { select: { fullName: true } } } },
                exam: { select: { title: true } },
                cbtExam: { select: { title: true } }
            },
            orderBy: { createdAt: 'asc' },
        });
        res.json({ data: materials });
    } catch (err) { next(err); }
});

// POST /api/exams/materials — upload a material file
router.post('/materials', requireRole('ADMIN', 'INSTRUCTOR'), matUpload.single('file'), async (req, res, next) => {
    try {
        const { title, description, examId, cbtExamId } = req.body;
        if (!title) return res.status(400).json({ error: 'Title is required' });
        if (!examId && !cbtExamId) return res.status(400).json({ error: 'examId or cbtExamId is required' });
        if (!req.file) return res.status(400).json({ error: 'File is required' });

        const material = await prisma.examMaterial.create({
            data: {
                title,
                description: description || null,
                examId: examId || null,
                cbtExamId: cbtExamId || null,
                url: `/uploads/exam-materials/${req.file.filename}`,
                filename: req.file.originalname,
                mimeType: req.file.mimetype,
                fileSize: req.file.size,
                uploadedById: req.user.id,
            },
        });
        res.status(201).json({ material });
    } catch (err) { next(err); }
});

// DELETE /api/exams/materials/:id
router.delete('/materials/:id', requireRole('ADMIN', 'INSTRUCTOR'), async (req, res, next) => {
    try {
        const material = await prisma.examMaterial.findUnique({ where: { id: req.params.id } });
        if (!material) return res.status(404).json({ error: 'Material not found' });

        // Delete file from disk
        const filePath = join(process.cwd(), material.url);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

        await prisma.examMaterial.delete({ where: { id: req.params.id } });
        res.json({ message: 'Material deleted' });
    } catch (err) { next(err); }
});
