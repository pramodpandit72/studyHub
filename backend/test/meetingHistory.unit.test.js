import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Meeting from '../src/models/Meeting.js';
import attendanceService from '../src/services/attendance.service.js';
import { leaveMeeting, joinMeeting } from '../src/controllers/meeting.controller.js';

const makeMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
};

test('Group 5.1: leaveMeeting preserves participant history and frees capacity seat', async () => {
  const hostId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const origFindById = Meeting.findById;
  const origFindOne = Meeting.findOne;
  const origRecordLeave = attendanceService.recordLeave;
  const origRecordJoin = attendanceService.recordJoin;

  try {
    const meetingDoc = new Meeting({
      title: 'DSA Revision',
      host: hostId,
      meetingCode: 'HIST01',
      meetingType: 'instant',
      startTime: new Date(),
      status: 'live',
      maxParticipants: 2,
      participants: [
        { user: hostId, role: 'host', joinedAt: new Date() },
        { user: userId, role: 'participant', joinedAt: new Date() },
      ],
    });
    meetingDoc.save = async () => meetingDoc;
    meetingDoc.populate = async () => meetingDoc;

    let leaveRecorded = false;
    Meeting.findById = async () => meetingDoc;
    attendanceService.recordLeave = async () => { leaveRecorded = true; };
    attendanceService.recordJoin = async () => {};

    assert.equal(meetingDoc.getParticipantCount(), 2);

    const resLeave = makeMockRes();
    await leaveMeeting({ params: { id: meetingDoc._id.toString() }, user: { _id: userId } }, resLeave);

    assert.equal(resLeave.statusCode, 200);
    assert.equal(leaveRecorded, true);
    // History preserved: user stays in participants array
    assert.equal(meetingDoc.isParticipant(userId), true);
    const entry = meetingDoc.participants.find((p) => p.user.toString() === userId.toString());
    assert.ok(entry.leftAt instanceof Date, 'leftAt must be recorded');
    // Capacity freed up for active count
    assert.equal(meetingDoc.getParticipantCount(), 1);

    // Rejoining clears leftAt and restores active seat without duplicating entry
    Meeting.findOne = async () => meetingDoc;
    const resRejoin = makeMockRes();
    await joinMeeting({ params: { code: 'HIST01' }, user: { _id: userId } }, resRejoin);
    assert.equal(resRejoin.statusCode, 200);
    assert.equal(meetingDoc.participants.length, 2);
    assert.equal(meetingDoc.getParticipantCount(), 2);
    assert.equal(entry.leftAt, undefined);
  } finally {
    Meeting.findById = origFindById;
    Meeting.findOne = origFindOne;
    attendanceService.recordLeave = origRecordLeave;
    attendanceService.recordJoin = origRecordJoin;
  }
});
