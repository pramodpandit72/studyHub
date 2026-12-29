import MockTest from '../models/MockTest.js';
import MockTestAttempt from '../models/MockTestAttempt.js';
import { mockTestsSeedData } from '../seeds/mockTest.seed.js';
import { rrbMockTestData } from '../seeds/rrbMockTest.data.js';
import { sendSuccess, sendError } from '../utils/response.js';

export const SUBMIT_GRACE_MS = 5000;

export const computeServerRemainingSeconds = (session, now = Date.now()) => {
  const maxSeconds = Math.max(1, (session?.durationMinutes || 15) * 60);
  if (session?.deadline) {
    const deadlineMs = new Date(session.deadline).getTime();
    if (!Number.isNaN(deadlineMs)) {
      return Math.min(maxSeconds, Math.max(0, Math.round((deadlineMs - now) / 1000)));
    }
  }
  if (session?.startedAt) {
    const startedMs = new Date(session.startedAt).getTime();
    if (!Number.isNaN(startedMs)) {
      const derivedDeadline = startedMs + maxSeconds * 1000;
      return Math.min(maxSeconds, Math.max(0, Math.round((derivedDeadline - now) / 1000)));
    }
  }
  return maxSeconds;
};

// Auto-seed mock tests if collection is empty
const ensureMockTestsSeeded = async () => {
  try {
    const count = await MockTest.countDocuments();
    if (count === 0) {
      await MockTest.insertMany(mockTestsSeedData);
      console.log('Auto-seeded initial mock tests collection.');
    }
    const rrbExists = await MockTest.findOne({ title: /RRB.*TCS.*Style/i });
    if (!rrbExists) {
      await MockTest.create(rrbMockTestData);
      console.log('Auto-seeded RRB TCS Style Full Mock Test.');
    }
  } catch (error) {
    console.error('Failed to auto-seed mock tests:', error);
  }
};

/**
 * Helper: Evaluate answers and calculate score & breakdown
 */
const evaluateTestAnswers = (test, answers = {}) => {
  let calculatedScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  const evaluatedAnswers = [];

  test.questions.forEach((q, idx) => {
    const selected = answers[idx] !== undefined ? answers[idx] : (answers[String(idx)] !== undefined ? answers[String(idx)] : -1);
    const isSelected = selected !== null && selected !== -1 && selected !== undefined;

    let isCorrect = false;
    let marksAwarded = 0;

    if (isSelected && Number(selected) === q.correctOptionIndex) {
      isCorrect = true;
      marksAwarded = q.marks !== undefined ? q.marks : (test.marksPerQuestion || 1);
      calculatedScore += marksAwarded;
      correctCount++;
    } else if (isSelected) {
      isCorrect = false;
      const negMarks = q.negativeMarks !== undefined ? q.negativeMarks : (test.negativeMarks !== undefined ? test.negativeMarks : 0.33);
      marksAwarded = -negMarks;
      calculatedScore += marksAwarded;
      incorrectCount++;
    } else {
      isCorrect = false;
      marksAwarded = 0;
      unattemptedCount++;
    }

    evaluatedAnswers.push({
      questionIndex: idx,
      questionText: q.questionText,
      options: q.options,
      selectedOption: isSelected ? Number(selected) : -1,
      correctOption: q.correctOptionIndex,
      isCorrect,
      marksAwarded,
      explanation: q.explanation || '',
    });
  });

  const finalScore = Math.max(0, Math.round(calculatedScore * 100) / 100);
  const totalMarks = test.totalMarks || (test.questions.length * 1);
  const percentage = totalMarks > 0 ? Math.max(0, Math.round(((finalScore / totalMarks) * 100) * 100) / 100) : 0;
  const isPassed = percentage >= (test.passingPercentage || 40);

  return {
    score: finalScore,
    totalMarks,
    percentage,
    isPassed,
    correctCount,
    incorrectCount,
    unattemptedCount,
    evaluatedAnswers,
  };
};

export const getMockTests = async (req, res) => {
  try {
    await ensureMockTestsSeeded();

    const { category, myCreated } = req.query;
    const filter = {};
    if (myCreated === 'true' && req.user) {
      filter.createdBy = req.user._id;
    } else if (category && category !== 'All') {
      filter.category = category;
    }

    const tests = await MockTest.find(filter).sort({ createdAt: -1 }).select('-questions.correctOptionIndex -questions.explanation').lean();

    const formattedTests = tests.map(test => ({
      _id: test._id,
      title: test.title,
      category: test.category,
      description: test.description,
      durationMinutes: test.durationMinutes,
      totalMarks: test.totalMarks || (test.questions?.length * 2),
      passingPercentage: test.passingPercentage || 40,
      difficulty: test.difficulty || 'Medium',
      hasNegativeMarking: test.hasNegativeMarking !== false,
      negativeMarks: test.negativeMarks !== undefined ? test.negativeMarks : 0.5,
      marksPerQuestion: test.marksPerQuestion || 2,
      questionsCount: test.questions?.length || 0,
      createdBy: test.createdBy,
      createdByName: test.createdByName || '',
      isCustom: Boolean(test.isCustom),
      createdAt: test.createdAt,
    }));

    return sendSuccess(res, 200, 'Mock tests retrieved successfully.', { tests: formattedTests });
  } catch (error) {
    console.error('Error fetching mock tests:', error);
    return sendError(res, 500, 'Failed to fetch mock tests.');
  }
};

export const getMockTestById = async (req, res) => {
  try {
    const test = await MockTest.findById(req.params.id)
      .select('-questions.correctOptionIndex -questions.explanation')
      .lean();

    if (!test) {
      return sendError(res, 404, 'Mock test not found.');
    }

    return sendSuccess(res, 200, 'Mock test fetched successfully.', { test });
  } catch (error) {
    if (error.name === 'CastError') {
      return sendError(res, 400, 'Invalid mock test ID format.');
    }
    console.error('Error fetching mock test:', error);
    return sendError(res, 500, 'Failed to fetch mock test.');
  }
};

export const createMockTest = async (req, res) => {
  try {
    const {
      title,
      category,
      description = '',
      durationMinutes = 15,
      passingPercentage = 40,
      difficulty = 'Medium',
      hasNegativeMarking = true,
      negativeMarks = 0.5,
      marksPerQuestion = 2,
      optionsCount = 4,
      questions = [],
    } = req.body;

    if (!title || !title.trim()) {
      return sendError(res, 400, 'Title is required.');
    }

    const validCategories = ['SSC', 'Banking', 'UPSC', 'Railway', 'GATE', 'State Government Exams', 'General / Other'];
    if (!category || !validCategories.includes(category)) {
      return sendError(res, 400, 'Exam category is required.');
    }

    const parsedDuration = parseInt(durationMinutes, 10);
    if (isNaN(parsedDuration) || parsedDuration < 1 || parsedDuration > 300) {
      return sendError(res, 400, 'Duration must be between 1 and 300 minutes.');
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      return sendError(res, 400, 'At least one question is required to create a mock test.');
    }

    const validatedQuestions = [];
    let calculatedTotalMarks = 0;

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.questionText || !q.questionText.trim()) {
        return sendError(res, 400, 'Question ' + (i + 1) + ' must have question text.');
      }

      if (!Array.isArray(q.options) || q.options.length < 2) {
        return sendError(res, 400, 'Question ' + (i + 1) + ' must have at least 2 options.');
      }

      const cleanOptions = q.options.map(opt => (opt !== undefined && opt !== null ? String(opt).trim() : ''));
      if (cleanOptions.some(opt => opt === '')) {
        return sendError(res, 400, 'Question ' + (i + 1) + ' has empty options. Please fill all option fields.');
      }

      const correctIndex = parseInt(q.correctOptionIndex, 10);
      if (isNaN(correctIndex) || correctIndex < 0 || correctIndex >= cleanOptions.length) {
        return sendError(res, 400, 'Question ' + (i + 1) + ' must have a valid correct answer option selected.');
      }

      const qMarks = q.marks !== undefined && !isNaN(Number(q.marks)) ? Math.min(100, Math.max(0.5, Number(q.marks))) : Math.min(100, Math.max(0.5, Number(marksPerQuestion || 2)));
      const qNegMarks = hasNegativeMarking
        ? (q.negativeMarks !== undefined && !isNaN(Number(q.negativeMarks)) ? Math.min(qMarks, Math.max(0, Number(q.negativeMarks))) : Math.min(qMarks, Math.max(0, Number(negativeMarks || 0.5))))
        : 0;

      calculatedTotalMarks += qMarks;

      validatedQuestions.push({
        questionText: q.questionText.trim(),
        options: cleanOptions,
        correctOptionIndex: correctIndex,
        marks: qMarks,
        negativeMarks: qNegMarks,
        explanation: q.explanation ? q.explanation.trim() : '',
      });
    }

    const parsedPassing = parseInt(passingPercentage, 10);
    const safePassing = Number.isNaN(parsedPassing) ? 40 : Math.min(100, Math.max(1, parsedPassing));
    const safeNegMarks = hasNegativeMarking ? Math.min(20, Math.max(0, Number(negativeMarks) || 0)) : 0;

    const newTest = await MockTest.create({
      title: title.trim(),
      category,
      description: description.trim(),
      durationMinutes: parsedDuration,
      totalMarks: Math.round(calculatedTotalMarks * 100) / 100,
      passingPercentage: safePassing,
      difficulty,
      hasNegativeMarking: Boolean(hasNegativeMarking),
      negativeMarks: safeNegMarks,
      marksPerQuestion: Number(marksPerQuestion || 2),
      optionsCount: Number(optionsCount || 4),
      createdBy: req.user._id,
      createdByName: req.user.name || 'User',
      isCustom: true,
      questions: validatedQuestions,
    });

    return sendSuccess(res, 201, 'Mock test created successfully.', { test: newTest });
  } catch (error) {
    console.error('Error creating mock test:', error);
    return sendError(res, 500, error.message || 'Failed to create mock test.');
  }
};

export const deleteMockTest = async (req, res) => {
  try {
    const test = await MockTest.findById(req.params.id);
    if (!test) {
      return sendError(res, 404, 'Mock test not found.');
    }

    const isCreator = test.createdBy && test.createdBy.toString() === req.user._id.toString();
    if (!isCreator && req.user.role !== 'Admin') {
      return sendError(res, 403, 'You are not authorized to delete this mock test.');
    }

    await MockTest.findByIdAndDelete(req.params.id);
    return sendSuccess(res, 200, 'Mock test deleted successfully.');
  } catch (error) {
    if (error.name === 'CastError') {
      return sendError(res, 400, 'Invalid mock test ID format.');
    }
    console.error('Error deleting mock test:', error);
    return sendError(res, 500, 'Failed to delete mock test.');
  }
};

// =========================================================================
// SESSION MANAGEMENT (SECURITY, RESUME SYSTEM & ACTIVITY TRACKING)
// =========================================================================

export const getSessionStatus = async (req, res) => {
  try {
    const testId = req.params.id;
    const test = await MockTest.findById(testId).lean();
    if (!test) return sendError(res, 404, 'Mock test not found.');

    const session = await MockTestAttempt.findOne({
      user: req.user._id,
      mockTest: testId,
      status: { $in: ['in_progress', 'interrupted'] },
    }).sort({ createdAt: -1 });

    if (!session) {
      return sendSuccess(res, 200, 'No active test session.', { hasActiveSession: false });
    }

    const now = Date.now();

    // 7-DAY PAUSE POLICY: If test was paused, user can attempt/resume within 7 days.
    // After 7 days from when test was paused, it is automatically submitted.
    if (session.isPaused || session.status === 'interrupted') {
      const pauseExpiresTime = session.pauseExpiresAt ? new Date(session.pauseExpiresAt).getTime() : null;
      if (pauseExpiresTime && now > pauseExpiresTime) {
        // Auto-finalize and submit after 7 days
        const evaluation = evaluateTestAnswers(test, session.savedAnswers || {});
        session.status = 'submitted';
        session.isPaused = false;
        session.submittedAt = new Date(pauseExpiresTime);
        session.score = evaluation.score;
        session.totalMarks = evaluation.totalMarks;
        session.percentage = evaluation.percentage;
        session.isPassed = evaluation.isPassed;
        session.correctCount = evaluation.correctCount;
        session.incorrectCount = evaluation.incorrectCount;
        session.unattemptedCount = evaluation.unattemptedCount;
        session.timeSpentSeconds = (session.durationMinutes || 15) * 60;
        session.answers = evaluation.evaluatedAnswers;
        session.activityEvents.push({
          type: 'test_expired',
          timestamp: new Date(pauseExpiresTime),
          details: '7-day pause window expired - test automatically finalized and submitted',
        });
        await session.save();

        return sendSuccess(res, 200, 'Session paused for more than 7 days and was automatically submitted.', {
          hasActiveSession: false,
          isExpired: true,
          autoSubmitted: true,
          attemptId: session._id,
        });
      }

      // Within 7 days: user can resume with preserved remaining seconds
      const preservedSeconds = session.remainingSecondsAtPause !== undefined && session.remainingSecondsAtPause !== null
        ? session.remainingSecondsAtPause
        : (session.deadline ? Math.max(1, Math.round((new Date(session.deadline).getTime() - (session.pausedAt ? new Date(session.pausedAt).getTime() : now)) / 1000)) : (session.durationMinutes || 15) * 60);

      return sendSuccess(res, 200, 'Active paused test session found.', {
        hasActiveSession: true,
        session: {
          _id: session._id,
          status: session.status,
          isPaused: true,
          pausedAt: session.pausedAt,
          pauseExpiresAt: session.pauseExpiresAt,
          startedAt: session.startedAt,
          deadline: session.deadline,
          remainingSeconds: preservedSeconds,
          durationMinutes: session.durationMinutes,
          resumeCount: session.resumeCount || 0,
          maxResumesAllowed: session.maxResumesAllowed || 4,
          resumesRemaining: Math.max(0, (session.maxResumesAllowed || 4) - (session.resumeCount || 0)),
          savedAnswers: session.savedAnswers || {},
          currentQuestionIndex: session.currentQuestionIndex || 0,
          tabSwitchCount: session.tabSwitchCount || 0,
          totalTimeAwaySeconds: session.totalTimeAwaySeconds || 0,
          fullscreenExitCount: session.fullscreenExitCount || 0,
          activityEvents: session.activityEvents || [],
        },
      });
    }

    const deadlineTime = session.deadline ? new Date(session.deadline).getTime() : (new Date(session.startedAt).getTime() + (session.durationMinutes || 15) * 60 * 1000);
    const remainingSeconds = Math.max(0, Math.round((deadlineTime - now) / 1000));

    if (remainingSeconds <= 0) {
      // Auto-expire session
      const evaluation = evaluateTestAnswers(test, session.savedAnswers || {});
      session.status = 'expired';
      session.submittedAt = new Date(deadlineTime);
      session.score = evaluation.score;
      session.totalMarks = evaluation.totalMarks;
      session.percentage = evaluation.percentage;
      session.isPassed = evaluation.isPassed;
      session.correctCount = evaluation.correctCount;
      session.incorrectCount = evaluation.incorrectCount;
      session.unattemptedCount = evaluation.unattemptedCount;
      session.timeSpentSeconds = (session.durationMinutes || 15) * 60;
      session.answers = evaluation.evaluatedAnswers;
      session.activityEvents.push({
        type: 'test_expired',
        timestamp: new Date(deadlineTime),
        details: 'Time expired - test automatically finalized by server',
      });
      await session.save();

      return sendSuccess(res, 200, 'Session has expired.', {
        hasActiveSession: false,
        isExpired: true,
        attemptId: session._id,
      });
    }

    return sendSuccess(res, 200, 'Active test session found.', {
      hasActiveSession: true,
      session: {
        _id: session._id,
        status: session.status,
        startedAt: session.startedAt,
        deadline: session.deadline,
        remainingSeconds,
        durationMinutes: session.durationMinutes,
        resumeCount: session.resumeCount || 0,
        maxResumesAllowed: session.maxResumesAllowed || 4,
        resumesRemaining: Math.max(0, (session.maxResumesAllowed || 4) - (session.resumeCount || 0)),
        savedAnswers: session.savedAnswers || {},
        currentQuestionIndex: session.currentQuestionIndex || 0,
        tabSwitchCount: session.tabSwitchCount || 0,
        totalTimeAwaySeconds: session.totalTimeAwaySeconds || 0,
        fullscreenExitCount: session.fullscreenExitCount || 0,
        activityEvents: session.activityEvents || [],
      },
    });
  } catch (error) {
    console.error('Error in getSessionStatus:', error);
    return sendError(res, 500, 'Failed to check session status.');
  }
};

export const startTestSession = async (req, res) => {
  try {
    const testId = req.params.id;
    const test = await MockTest.findById(testId);
    if (!test) return sendError(res, 404, 'Mock test not found.');

    const now = Date.now();

    // Check for existing active session
    let existingSession = await MockTestAttempt.findOne({
      user: req.user._id,
      mockTest: testId,
      status: { $in: ['in_progress', 'interrupted'] },
    }).sort({ createdAt: -1 });

    if (existingSession) {
      const isPaused = existingSession.isPaused || existingSession.status === 'interrupted';
      const pauseExpiresTime = existingSession.pauseExpiresAt ? new Date(existingSession.pauseExpiresAt).getTime() : null;

      let remainingSeconds = 0;
      if (isPaused) {
        if (pauseExpiresTime && now > pauseExpiresTime) {
          remainingSeconds = 0;
        } else {
          remainingSeconds = existingSession.remainingSecondsAtPause !== undefined && existingSession.remainingSecondsAtPause !== null
            ? existingSession.remainingSecondsAtPause
            : (existingSession.durationMinutes || 15) * 60;
        }
      } else {
        const deadlineTime = existingSession.deadline
          ? new Date(existingSession.deadline).getTime()
          : (new Date(existingSession.startedAt).getTime() + (existingSession.durationMinutes || 15) * 60 * 1000);
        remainingSeconds = Math.max(0, Math.round((deadlineTime - now) / 1000));
      }

      if (remainingSeconds > 0) {
        return sendSuccess(res, 200, 'Active session already exists.', {
          session: {
            _id: existingSession._id,
            status: existingSession.status,
            startedAt: existingSession.startedAt,
            deadline: existingSession.deadline,
            remainingSeconds,
            durationMinutes: existingSession.durationMinutes,
            resumeCount: existingSession.resumeCount || 0,
            maxResumesAllowed: existingSession.maxResumesAllowed || 4,
            resumesRemaining: Math.max(0, (existingSession.maxResumesAllowed || 4) - (existingSession.resumeCount || 0)),
            savedAnswers: existingSession.savedAnswers || {},
            currentQuestionIndex: existingSession.currentQuestionIndex || 0,
            tabSwitchCount: existingSession.tabSwitchCount || 0,
            totalTimeAwaySeconds: existingSession.totalTimeAwaySeconds || 0,
            fullscreenExitCount: existingSession.fullscreenExitCount || 0,
            activityEvents: existingSession.activityEvents || [],
          },
          isExisting: true,
        });
      } else {
        // Expire old session
        const evalOld = evaluateTestAnswers(test, existingSession.savedAnswers || {});
        const expiredAt = existingSession.deadline
          ? new Date(existingSession.deadline)
          : new Date(now);
        existingSession.status = 'expired';
        existingSession.submittedAt = expiredAt;
        existingSession.score = evalOld.score;
        existingSession.totalMarks = evalOld.totalMarks;
        existingSession.percentage = evalOld.percentage;
        existingSession.isPassed = evalOld.isPassed;
        existingSession.correctCount = evalOld.correctCount;
        existingSession.incorrectCount = evalOld.incorrectCount;
        existingSession.unattemptedCount = evalOld.unattemptedCount;
        existingSession.timeSpentSeconds = (existingSession.durationMinutes || 15) * 60;
        existingSession.answers = evalOld.evaluatedAnswers;
        await existingSession.save();
      }
    }

    const durationMinutes = test.durationMinutes || 15;
    const deadline = new Date(now + durationMinutes * 60 * 1000);

    const newSession = new MockTestAttempt({
      user: req.user._id,
      mockTest: test._id,
      status: 'in_progress',
      startedAt: new Date(now),
      deadline,
      durationMinutes,
      resumeCount: 0,
      maxResumesAllowed: 4,
      resumes: [],
      activityEvents: [
        {
          type: 'test_started',
          timestamp: new Date(now),
          details: 'Test officially started after instructions confirmation',
        },
      ],
      tabSwitchCount: 0,
      totalTimeAwaySeconds: 0,
      fullscreenExitCount: 0,
      savedAnswers: {},
      currentQuestionIndex: 0,
    });

    await newSession.save();

    return sendSuccess(res, 201, 'Test session created successfully.', {
      session: {
        _id: newSession._id,
        status: newSession.status,
        startedAt: newSession.startedAt,
        deadline: newSession.deadline,
        remainingSeconds: durationMinutes * 60,
        durationMinutes,
        resumeCount: 0,
        maxResumesAllowed: 4,
        resumesRemaining: 4,
        savedAnswers: {},
        currentQuestionIndex: 0,
        tabSwitchCount: 0,
        totalTimeAwaySeconds: 0,
        fullscreenExitCount: 0,
        activityEvents: newSession.activityEvents,
      },
      isExisting: false,
    });
  } catch (error) {
    console.error('Error starting test session:', error);
    return sendError(res, 500, 'Failed to start test session.');
  }
};

export const saveSessionAnswer = async (req, res) => {
  try {
    const testId = req.params.id;
    const { questionIndex, selectedOption, currentQuestionIndex } = req.body;

    const saveQuery = {
      user: req.user._id,
      mockTest: testId,
      status: { $in: ['in_progress', 'interrupted'] },
    };
    if (req.body.sessionId) saveQuery._id = req.body.sessionId;
    const session = await MockTestAttempt.findOne(saveQuery).sort({ createdAt: -1 });

    if (!session) return sendError(res, 404, 'No active test session found.');

    const now = Date.now();
    if (session.isPaused || session.status === 'interrupted') {
      return sendError(res, 400, 'Cannot save answers while the test session is paused.');
    }
    if (session.deadline && new Date(session.deadline).getTime() < now) {
      return sendError(res, 400, 'Test time has expired. Cannot save further answers.');
    }

    const qIdx = Number(questionIndex);
    if (!Number.isInteger(qIdx) || qIdx < 0) {
      return sendError(res, 400, 'Invalid question index.');
    }

    if (!session.savedAnswers || typeof session.savedAnswers !== 'object') {
      session.savedAnswers = {};
    }

    if (selectedOption === null || selectedOption === -1 || selectedOption === undefined) {
      delete session.savedAnswers[String(qIdx)];
      delete session.savedAnswers[qIdx];
    } else {
      const optIdx = Number(selectedOption);
      if (!Number.isInteger(optIdx) || optIdx < 0) {
        return sendError(res, 400, 'Invalid option index.');
      }
      session.savedAnswers[String(qIdx)] = optIdx;
    }

    if (currentQuestionIndex !== undefined) {
      session.currentQuestionIndex = Number(currentQuestionIndex);
    }

    session.markModified('savedAnswers');
    await session.save();

    return sendSuccess(res, 200, 'Answer saved successfully.', {
      savedAnswers: session.savedAnswers,
    });
  } catch (error) {
    console.error('Error saving session answer:', error);
    return sendError(res, 500, 'Failed to save session answer.');
  }
};

export const recordSessionActivity = async (req, res) => {
  try {
    const testId = req.params.id;
    const { type, leftAt, returnedAt, durationSeconds, details } = req.body;

    const saveQuery = {
      user: req.user._id,
      mockTest: testId,
      status: { $in: ['in_progress', 'interrupted'] },
    };
    if (req.body.sessionId) saveQuery._id = req.body.sessionId;
    const session = await MockTestAttempt.findOne(saveQuery).sort({ createdAt: -1 });

    if (!session) return sendError(res, 404, 'No active test session found.');

    const eventTimestamp = leftAt ? new Date(leftAt) : new Date();
    const returnTimestamp = returnedAt ? new Date(returnedAt) : undefined;
    const duration = Math.max(0, Math.round(Number(durationSeconds) || 0));

    session.activityEvents.push({
      type,
      timestamp: eventTimestamp,
      returnedAt: returnTimestamp,
      durationSeconds: duration,
      details: details || '',
    });

    if (type === 'tab_visible' || type === 'tab_hidden') {
      if (type === 'tab_visible') {
        session.tabSwitchCount = (session.tabSwitchCount || 0) + 1;
        if (duration > 0) {
          session.totalTimeAwaySeconds = (session.totalTimeAwaySeconds || 0) + duration;
        }
      }
    } else if (type === 'fullscreen_exit') {
      session.fullscreenExitCount = (session.fullscreenExitCount || 0) + 1;
    } else if (type === 'session_interrupted') {
      // Idempotency: if already paused with a preserved remaining time, do NOT overwrite it
      // against the ticking wall-clock deadline!
      if (
        (session.isPaused || session.status === 'interrupted') &&
        session.remainingSecondsAtPause !== undefined &&
        session.remainingSecondsAtPause !== null
      ) {
        return sendSuccess(res, 200, 'Session is already paused.', {
          tabSwitchCount: session.tabSwitchCount,
          totalTimeAwaySeconds: session.totalTimeAwaySeconds,
          fullscreenExitCount: session.fullscreenExitCount,
          remainingSeconds: session.remainingSecondsAtPause,
        });
      }
      const now = Date.now();
      const serverRemaining = computeServerRemainingSeconds(session, now);
      if (serverRemaining <= 0) {
        return sendError(res, 400, 'Test time has already expired and cannot be paused.');
      }
      session.status = 'interrupted';
      session.isPaused = true;
      const pauseDate = new Date(now);
      session.pausedAt = pauseDate;
      // Exactly 7 days resume window; remaining time is ALWAYS derived from server deadline
      session.pauseExpiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000);
      session.remainingSecondsAtPause = serverRemaining;
    }

    await session.save();

    return sendSuccess(res, 200, 'Activity recorded successfully.', {
      tabSwitchCount: session.tabSwitchCount,
      totalTimeAwaySeconds: session.totalTimeAwaySeconds,
      fullscreenExitCount: session.fullscreenExitCount,
    });
  } catch (error) {
    console.error('Error recording session activity:', error);
    return sendError(res, 500, 'Failed to record session activity.');
  }
};

export const resumeTestSession = async (req, res) => {
  try {
    const testId = req.params.id;
    const saveQuery = {
      user: req.user._id,
      mockTest: testId,
      status: { $in: ['in_progress', 'interrupted'] },
    };
    if (req.body.sessionId) saveQuery._id = req.body.sessionId;
    const session = await MockTestAttempt.findOne(saveQuery).sort({ createdAt: -1 });

    if (!session) return sendError(res, 404, 'No active test session available to resume.');

    const now = Date.now();

    // Check if 7-day pause window has expired
    if ((session.isPaused || session.status === 'interrupted') && session.pauseExpiresAt) {
      if (now > new Date(session.pauseExpiresAt).getTime()) {
        const test = await MockTest.findById(testId);
        const evalExpired = evaluateTestAnswers(test, session.savedAnswers || {});
        session.status = 'submitted';
        session.isPaused = false;
        session.submittedAt = new Date(session.pauseExpiresAt);
        session.score = evalExpired.score;
        session.totalMarks = evalExpired.totalMarks;
        session.percentage = evalExpired.percentage;
        session.isPassed = evalExpired.isPassed;
        session.correctCount = evalExpired.correctCount;
        session.incorrectCount = evalExpired.incorrectCount;
        session.unattemptedCount = evalExpired.unattemptedCount;
        session.timeSpentSeconds = (session.durationMinutes || 15) * 60;
        session.answers = evalExpired.evaluatedAnswers;
        session.activityEvents.push({
          type: 'test_expired',
          timestamp: new Date(session.pauseExpiresAt),
          details: '7-day pause window expired - test automatically finalized and submitted',
        });
        await session.save();
        return sendError(res, 400, 'Test was paused for more than 7 days and has been automatically submitted.');
      }
    }

    // STRICT RESUME POLICY: Maximum 4 resume attempts per session
    const currentResumes = session.resumeCount || 0;
    const maxAllowed = session.maxResumesAllowed || 4;

    if (currentResumes >= maxAllowed) {
      return sendError(res, 400, `Maximum resume limit of ${maxAllowed} attempts has been reached for this test session.`);
    }

    // Determine remaining seconds to restore
    let remainingSeconds = session.remainingSecondsAtPause !== undefined && session.remainingSecondsAtPause !== null
      ? session.remainingSecondsAtPause
      : (session.deadline ? Math.max(0, Math.round((new Date(session.deadline).getTime() - now) / 1000)) : (session.durationMinutes || 15) * 60);

    if (remainingSeconds <= 0) {
      session.status = 'expired';
      session.submittedAt = new Date(now);
      const test = await MockTest.findById(testId);
      const evalExpired = evaluateTestAnswers(test, session.savedAnswers || {});
      session.score = evalExpired.score;
      session.totalMarks = evalExpired.totalMarks;
      session.percentage = evalExpired.percentage;
      session.isPassed = evalExpired.isPassed;
      session.correctCount = evalExpired.correctCount;
      session.incorrectCount = evalExpired.incorrectCount;
      session.unattemptedCount = evalExpired.unattemptedCount;
      session.timeSpentSeconds = (session.durationMinutes || 15) * 60;
      session.answers = evalExpired.evaluatedAnswers;
      await session.save();
      return sendError(res, 400, 'Test duration has expired. This session can no longer be resumed.');
    }

    session.resumeCount = currentResumes + 1;
    session.status = 'in_progress';
    session.isPaused = false;
    session.deadline = new Date(now + remainingSeconds * 1000);
    session.remainingSecondsAtPause = undefined;

    session.resumes.push({
      resumedAt: new Date(now),
      durationAwaySeconds: 0,
      details: `Resume attempt ${session.resumeCount} of ${maxAllowed}`,
    });

    session.activityEvents.push({
      type: 'test_resumed',
      timestamp: new Date(now),
      details: `User resumed the test (Attempt ${session.resumeCount} of ${maxAllowed})`,
    });

    await session.save();

    return sendSuccess(res, 200, 'Session resumed successfully.', {
      session: {
        _id: session._id,
        status: session.status,
        startedAt: session.startedAt,
        deadline: session.deadline,
        remainingSeconds,
        durationMinutes: session.durationMinutes,
        resumeCount: session.resumeCount,
        maxResumesAllowed: maxAllowed,
        resumesRemaining: Math.max(0, maxAllowed - session.resumeCount),
        savedAnswers: session.savedAnswers || {},
        currentQuestionIndex: session.currentQuestionIndex || 0,
        tabSwitchCount: session.tabSwitchCount || 0,
        totalTimeAwaySeconds: session.totalTimeAwaySeconds || 0,
        fullscreenExitCount: session.fullscreenExitCount || 0,
        activityEvents: session.activityEvents || [],
      },
    });
  } catch (error) {
    console.error('Error resuming test session:', error);
    return sendError(res, 500, 'Failed to resume test session.');
  }
};

export const submitMockTest = async (req, res) => {
  try {
    const { answers = {}, timeSpentSeconds = 0 } = req.body;
    const test = await MockTest.findById(req.params.id);

    if (!test) {
      return sendError(res, 404, 'Mock test not found.');
    }

    // Look for active session first
    let session = await MockTestAttempt.findOne({
      user: req.user._id,
      mockTest: test._id,
      status: { $in: ['in_progress', 'interrupted'] },
    }).sort({ createdAt: -1 });

    // Require an active session — repeat submits return the existing submitted/expired result
    // and never create or re-grade a new attempt. Retakes must go through /session/start.
    if (!session) {
      const existingFinal = await MockTestAttempt.findOne({
        user: req.user._id,
        mockTest: test._id,
        status: { $in: ['submitted', 'expired'] },
      }).sort({ createdAt: -1 });

      if (existingFinal) {
        return sendSuccess(res, 200, 'Mock test already submitted.', {
          attempt: existingFinal,
        });
      }

      return sendError(res, 400, 'No active test session found. Please start the test first.');
    }

    const now = Date.now();
    const isPausedSession = Boolean(session.isPaused || session.status === 'interrupted');
    const deadlineMs = session.deadline
      ? new Date(session.deadline).getTime()
      : (session.startedAt ? new Date(session.startedAt).getTime() + (session.durationMinutes || 15) * 60 * 1000 : null);
    const isLateSubmit = Boolean(!isPausedSession && deadlineMs && now > (deadlineMs + SUBMIT_GRACE_MS));

    // On late submit past deadline + grace window, score ONLY answers already saved on the server.
    // While paused, also ignore any un-saved client answers submitted after pausing.
    const safeClientAnswers = (answers && typeof answers === 'object' && !Array.isArray(answers)) ? answers : {};
    const answersToGrade = (isLateSubmit || isPausedSession)
      ? { ...(session.savedAnswers || {}) }
      : { ...(session.savedAnswers || {}), ...safeClientAnswers };

    const evaluation = evaluateTestAnswers(test, answersToGrade);

    const maxDurationSeconds = (session.durationMinutes || test.durationMinutes || 15) * 60;
    const effectiveEndMs = (isLateSubmit && deadlineMs) ? deadlineMs : now;
    const actualTimeSpent = session.startedAt
      ? Math.min(maxDurationSeconds, Math.max(1, Math.round((effectiveEndMs - new Date(session.startedAt).getTime()) / 1000)))
      : Math.min(maxDurationSeconds, Math.max(1, Math.round(Number(timeSpentSeconds) || 60)));

    session.status = isLateSubmit ? 'expired' : 'submitted';
    session.isPaused = false;
    session.submittedAt = new Date(effectiveEndMs);
    session.score = evaluation.score;
    session.totalMarks = evaluation.totalMarks;
    session.percentage = evaluation.percentage;
    session.isPassed = evaluation.isPassed;
    session.correctCount = evaluation.correctCount;
    session.incorrectCount = evaluation.incorrectCount;
    session.unattemptedCount = evaluation.unattemptedCount;
    session.timeSpentSeconds = actualTimeSpent;
    session.answers = evaluation.evaluatedAnswers;
    session.activityEvents.push({
      type: isLateSubmit ? 'test_expired' : 'test_submitted',
      timestamp: new Date(now),
      details: isLateSubmit
        ? 'Late submission past deadline grace window - graded using previously saved answers only'
        : 'Test officially submitted for final score evaluation',
    });
    await session.save();

    return sendSuccess(res, 201, 'Mock test submitted successfully.', {
      attempt: {
        _id: session._id,
        mockTestId: test._id,
        mockTestTitle: test.title,
        category: test.category,
        score: session.score,
        totalMarks: session.totalMarks,
        percentage: session.percentage,
        isPassed: session.isPassed,
        passingPercentage: test.passingPercentage || 40,
        correctCount: session.correctCount,
        incorrectCount: session.incorrectCount,
        unattemptedCount: session.unattemptedCount,
        totalQuestions: test.questions.length,
        timeSpentSeconds: session.timeSpentSeconds,
        startedAt: session.startedAt,
        submittedAt: session.submittedAt,
        tabSwitchCount: session.tabSwitchCount || 0,
        totalTimeAwaySeconds: session.totalTimeAwaySeconds || 0,
        fullscreenExitCount: session.fullscreenExitCount || 0,
        resumeCount: session.resumeCount || 0,
        maxResumesAllowed: session.maxResumesAllowed || 4,
        resumesRemaining: Math.max(0, (session.maxResumesAllowed || 4) - (session.resumeCount || 0)),
        activityEvents: session.activityEvents || [],
        answers: session.answers,
        createdAt: session.createdAt,
      },
    });
  } catch (error) {
    console.error('Error submitting mock test:', error);
    return sendError(res, 500, 'Failed to submit mock test.');
  }
};

export const getAttemptResult = async (req, res) => {
  try {
    const attempt = await MockTestAttempt.findById(req.params.attemptId)
      .populate('mockTest', 'title category description durationMinutes passingPercentage')
      .lean();

    if (!attempt) {
      return sendError(res, 404, 'Test attempt result not found.');
    }

    if (attempt.user.toString() !== req.user._id.toString()) {
      return sendError(res, 403, 'Unauthorized to view this attempt result.');
    }

    const maxResumes = attempt.maxResumesAllowed || 4;
    const resumesUsed = attempt.resumeCount || 0;

    return sendSuccess(res, 200, 'Attempt result fetched successfully.', {
      attempt: {
        ...attempt,
        resumesRemaining: Math.max(0, maxResumes - resumesUsed),
        maxResumesAllowed: maxResumes,
        mockTestTitle: attempt.mockTest?.title,
        category: attempt.mockTest?.category,
      },
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return sendError(res, 400, 'Invalid attempt ID format.');
    }
    console.error('Error fetching test attempt:', error);
    return sendError(res, 500, 'Failed to fetch test attempt.');
  }
};

export const getMyAttempts = async (req, res) => {
  try {
    const attempts = await MockTestAttempt.find({
      user: req.user._id,
      status: { $in: ['submitted', 'expired'] },
    })
      .sort({ createdAt: -1 })
      .populate('mockTest', 'title category')
      .lean();

    return sendSuccess(res, 200, 'Past attempts retrieved.', { attempts });
  } catch (error) {
    console.error('Error fetching attempts:', error);
    return sendError(res, 500, 'Failed to fetch past attempts.');
  }
};
