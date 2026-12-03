import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import ejs from 'ejs';
import Application from '../models/Application.js';
import Job from '../models/Job.js';
import Internship from '../models/Internship.js';
import User from '../models/User.js';
import { getDashboard } from '../controller/userController.js';
import {
    applyPosition,
    getApplicationsPage,
    updateApplicationStatus,
    withdrawApplication
} from '../controller/applicationController.js';
import applicationRoutes from '../routes/applicationRoutes.js';
import internshipRoutes from '../routes/internshipRoutes.js';

const originals = {
    applicationCreate: Application.create,
    applicationFind: Application.find,
    applicationFindOne: Application.findOne,
    applicationFindOneAndUpdate: Application.findOneAndUpdate,
    applicationFindOneAndDelete: Application.findOneAndDelete,
    internshipFind: Internship.find,
    internshipFindById: Internship.findById,
    internshipFindOne: Internship.findOne,
    jobFind: Job.find,
    jobFindById: Job.findById,
    jobFindOne: Job.findOne,
    userFindById: User.findById
};
const viewsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../views');

afterEach(() => {
    Application.create = originals.applicationCreate;
    Application.find = originals.applicationFind;
    Application.findOne = originals.applicationFindOne;
    Application.findOneAndUpdate = originals.applicationFindOneAndUpdate;
    Application.findOneAndDelete = originals.applicationFindOneAndDelete;
    Internship.find = originals.internshipFind;
    Internship.findById = originals.internshipFindById;
    Internship.findOne = originals.internshipFindOne;
    Job.find = originals.jobFind;
    Job.findById = originals.jobFindById;
    Job.findOne = originals.jobFindOne;
    User.findById = originals.userFindById;
});

function responseRecorder() {
    return {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        render(view, locals) {
            this.view = view;
            this.locals = locals;
            return this;
        }
    };
}

test('application endpoint rejects missing opportunity references and invalid types', async () => {
    const res = responseRecorder();
    await applyPosition({
        user: { _id: new mongoose.Types.ObjectId() },
        body: { jobOrInternshipId: '', type: 'Job' }
    }, res, assert.fail);

    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /valid opportunity/);
});

test('application endpoint rejects opportunities that do not exist', async () => {
    const id = new mongoose.Types.ObjectId();
    Job.findById = () => ({ select: async () => null });
    Job.findOne = () => ({ select: async () => null });
    const res = responseRecorder();
    await applyPosition({
        user: { _id: new mongoose.Types.ObjectId() },
        body: { jobOrInternshipId: String(id), type: 'Job' }
    }, res, assert.fail);

    assert.equal(res.statusCode, 404);
    assert.match(res.body.message, /not found/);
});

test('application endpoint saves a new user application and rejects duplicates', async () => {
    const userId = new mongoose.Types.ObjectId();
    const opportunityId = new mongoose.Types.ObjectId();
    Job.findById = () => ({ select: async () => ({ _id: opportunityId }) });
    Application.findOne = async () => null;
    let saved;
    Application.create = async (application) => {
        saved = application;
        return { ...application, _id: new mongoose.Types.ObjectId() };
    };
    const res = responseRecorder();
    await applyPosition({
        user: { _id: userId },
        body: { jobOrInternshipId: String(opportunityId), type: 'Job' }
    }, res, assert.fail);

    assert.equal(res.statusCode, 201);
    assert.equal(String(saved.userId), String(userId));
    assert.equal(String(saved.jobOrInternshipId), String(opportunityId));

    Application.findOne = async () => ({ _id: new mongoose.Types.ObjectId() });
    const duplicate = responseRecorder();
    await applyPosition({
        user: { _id: userId },
        body: { jobOrInternshipId: String(opportunityId), type: 'Job' }
    }, duplicate, assert.fail);
    assert.equal(duplicate.statusCode, 409);
});

test('internship applications accept legacy listings stored in the jobs collection', async () => {
    const userId = new mongoose.Types.ObjectId();
    const opportunityId = new mongoose.Types.ObjectId();
    Internship.findById = () => ({ select: async () => null });
    Internship.findOne = () => ({ select: async () => null });
    Job.findById = (id) => {
        assert.equal(String(id), String(opportunityId));
        return { select: async () => ({ _id: opportunityId, type: ' internships ' }) };
    };
    Application.findOne = async () => null;
    let savedApplication;
    Application.create = async (data) => {
        savedApplication = data;
        return data;
    };
    const res = responseRecorder();

    await applyPosition({
        user: { _id: userId },
        body: { jobOrInternshipId: String(opportunityId), type: 'Internship' }
    }, res, assert.fail);

    assert.equal(res.statusCode, 201);
    assert.equal(savedApplication.type, 'Internship');
});

test('internship applications resolve a slug and save the canonical MongoDB ID', async () => {
    const userId = new mongoose.Types.ObjectId();
    const opportunityId = new mongoose.Types.ObjectId();
    Internship.findOne = (query) => {
        assert.deepEqual(query, { slug: 'database-api-intern' });
        return { select: async () => ({ _id: opportunityId }) };
    };
    Application.findOne = async () => null;
    let savedApplication;
    Application.create = async (data) => {
        savedApplication = data;
        return data;
    };
    const res = responseRecorder();

    await applyPosition({
        user: { _id: userId },
        body: { jobOrInternshipId: 'database-api-intern', type: 'Internship' }
    }, res, assert.fail);

    assert.equal(res.statusCode, 201);
    assert.equal(String(savedApplication.jobOrInternshipId), String(opportunityId));
    assert.equal(savedApplication.type, 'Internship');
});

test('unified tracker normalizes legacy job-typed internship applications and resolves listing details', async () => {
    const userId = new mongoose.Types.ObjectId();
    const opportunityId = new mongoose.Types.ObjectId();
    const legacyListing = {
        _id: opportunityId,
        title: 'React UI Intern',
        company: 'Code Studio',
        location: 'Remote',
        type: ' internships '
    };
    Application.find = () => ({
        sort() {
            return this;
        },
        lean: async () => [{
            _id: new mongoose.Types.ObjectId(),
            userId,
            jobOrInternshipId: opportunityId,
            type: 'Job',
            status: 'Applied'
        }]
    });
    Job.find = (query) => ({
        select() {
            this.query = query;
            return this;
        },
        lean: async () => [legacyListing]
    });
    Internship.find = () => ({
        select() {
            return this;
        },
        lean: async () => []
    });
    const res = responseRecorder();

    await getApplicationsPage({ user: { _id: userId } }, res, assert.fail);

    assert.equal(res.view, 'applications');
    assert.equal(res.locals.applications[0].type, 'Internship');
    assert.equal(res.locals.applications[0].opportunity.title, 'React UI Intern');
});

test('application status endpoint validates status and only updates the signed-in user application', async () => {
    const userId = new mongoose.Types.ObjectId();
    const applicationId = new mongoose.Types.ObjectId();
    let updateQuery;
    let update;
    Application.findOneAndUpdate = async (query, changes, options) => {
        updateQuery = query;
        update = { changes, options };
        return { _id: applicationId, userId, status: changes.$set.status };
    };

    const res = responseRecorder();
    await updateApplicationStatus({
        params: { id: String(applicationId) },
        body: { status: 'Interview' },
        user: { _id: userId }
    }, res, assert.fail);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(updateQuery, { _id: String(applicationId), userId });
    assert.equal(update.changes.$set.status, 'Interview');
    assert.equal(update.options.runValidators, true);

    const invalid = responseRecorder();
    await updateApplicationStatus({
        params: { id: String(applicationId) },
        body: { status: 'Hired' },
        user: { _id: userId }
    }, invalid, assert.fail);
    assert.equal(invalid.statusCode, 400);
});

test('withdraw endpoint removes only the signed-in user application', async () => {
    const userId = new mongoose.Types.ObjectId();
    const applicationId = new mongoose.Types.ObjectId();
    let deleteQuery;
    Application.findOneAndDelete = async (query) => {
        deleteQuery = query;
        return { _id: applicationId, userId };
    };
    const res = responseRecorder();

    await withdrawApplication({
        params: { id: String(applicationId) },
        user: { _id: userId }
    }, res, assert.fail);

    assert.deepEqual(deleteQuery, { _id: String(applicationId), userId });
    assert.equal(res.body.message, 'Application removed from your tracker.');
});

test('application tracker renders the lifecycle status control for saved opportunities', async () => {
    const html = await ejs.renderFile(path.join(viewsDirectory, 'applications.ejs'), {
        user: null,
        path: '/applications',
        selectedApplication: null,
        applications: [{
            _id: 'application-id',
            type: ' internship ',
            status: 'Interview',
            createdAt: new Date('2026-01-01T00:00:00Z'),
            opportunity: { title: 'Design Intern', company: 'Studio', location: 'Remote' }
        }]
    });

    assert.match(html, /value="Interview" selected/);
    assert.match(html, /id="totalApplicationsKpi">1<\/h3>/);
    assert.match(html, /id="jobsAppliedKpi">0<\/h3>/);
    assert.match(html, /id="internshipsAppliedKpi">1<\/h3>/);
    assert.match(html, /id="interviewsScheduledKpi">1<\/h3>/);
    assert.match(html, /data-type="Internship"/);
    assert.match(html, /status-interview/);
    assert.match(html, /class="[^"]*application-withdraw"/);
    assert.match(html, /id="statusFilter"/);
    assert.match(html, /id="applicationSearch"/);
    assert.match(html, /method: 'DELETE'/);
    assert.match(html, /\/applications\/api\/\$\{encodeURIComponent\(select\.dataset\.id\)\}\/status/);
});

test('application tracker shows discovery links when there are no applications', async () => {
    const html = await ejs.renderFile(path.join(viewsDirectory, 'applications.ejs'), {
        user: null,
        path: '/applications',
        selectedApplication: null,
        applications: []
    });

    assert.match(html, /No applications yet/);
    assert.match(html, /href="\/jobs"/);
    assert.match(html, /href="\/internships"/);
    assert.match(html, /id="applicationsTableCard" class="[^"]*d-none"/);
});

test('dashboard exposes a direct link to the unified applications tracker', async () => {
    const html = await ejs.renderFile(path.join(viewsDirectory, 'dashboard.ejs'), {
        user: { name: 'Student' },
        path: '/dashboard',
        applications: []
    });

    assert.match(html, /href="\/applications" class="text-decoration-none fw-semibold small text-primary">My Applications<\/a>/);
});

test('dashboard resolves normalized internship applications from legacy Job records', async () => {
    const userId = new mongoose.Types.ObjectId();
    const opportunityId = new mongoose.Types.ObjectId();
    User.findById = async () => ({ _id: userId, name: 'Student' });
    Application.find = () => ({
        sort() {
            return this;
        },
        lean: async () => [{
            _id: new mongoose.Types.ObjectId(),
            userId,
            jobOrInternshipId: opportunityId,
            type: 'Job',
            status: 'Applied'
        }]
    });
    Job.find = () => ({
        select() {
            return this;
        },
        lean: async () => [{
            _id: opportunityId,
            title: 'React UI Intern',
            company: 'Code Studio',
            type: ' internships '
        }]
    });
    Internship.find = () => ({
        select() {
            return this;
        },
        lean: async () => []
    });
    const res = responseRecorder();

    await getDashboard({ user: { _id: userId } }, res);

    assert.equal(res.view, 'dashboard');
    assert.equal(res.locals.applications[0].type, 'Internship');
    assert.equal(res.locals.applications[0].role, 'React UI Intern');
    assert.equal(res.locals.applications[0].companyName, 'Code Studio');
});

test('job listing Apply Now records the opportunity as a Job', async () => {
    const html = await ejs.renderFile(path.join(viewsDirectory, 'jobs.ejs'), {
        user: null,
        path: '/jobs',
        jobs: [{
            _id: 'job-id',
            title: 'Frontend Developer',
            company: 'Studio',
            location: 'Remote',
            type: 'Full-time',
            description: 'Build user interfaces.',
            salary: 'Competitive',
            postedDate: 'Today',
            applyLink: '#'
        }]
    });

    assert.match(html, /Apply Now/);
    assert.match(html, /jobOrInternshipId: button\.dataset\.id, type: 'Job'/);
    assert.match(html, /trackerLink\.href = '\/applications'/);
});

test('application and internship routers use paths relative to their app mounts', () => {
    const applicationPaths = applicationRoutes.stack
        .filter((layer) => layer.route)
        .map((layer) => layer.route.path);
    const internshipPaths = internshipRoutes.stack
        .filter((layer) => layer.route)
        .map((layer) => layer.route.path);

    assert.deepEqual(applicationPaths, ['/', '/view/:id', '/api/apply', '/api/:id/status', '/api/:id']);
    assert.deepEqual(internshipPaths, ['/', '/api/internships']);
});
