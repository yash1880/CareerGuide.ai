import Application from '../models/Application.js';
import mongoose from 'mongoose';
import Internship from '../models/Internship.js';
import Job from '../models/Job.js';

const APPLICATION_STATUSES = ['Applied', 'In Review', 'Interview', 'Offer', 'Rejected'];

const normalizeApplicationType = (type) => {
    const normalizedType = typeof type === 'string' ? type.trim().toLocaleLowerCase() : '';
    return normalizedType === 'internship' || normalizedType === 'internships'
        ? 'Internship'
        : 'Job';
};

const findOpportunityByReference = async (Model, reference) => {
    if (mongoose.isValidObjectId(reference)) {
        const opportunity = await Model.findById(reference).select('_id type');
        if (opportunity) return opportunity;
    }

    return Model.findOne({ slug: reference }).select('_id type');
};

const getApplicationsForUser = async (userId) => {
    const applications = await Application.find({ userId }).sort({ createdAt: -1 }).lean();
    const opportunityIds = applications.map((application) => application.jobOrInternshipId);
    const [jobs, internships] = await Promise.all([
        Job.find({ _id: { $in: opportunityIds } }).select('title company location type').lean(),
        Internship.find({ _id: { $in: opportunityIds } }).select('title company location').lean()
    ]);
    const opportunities = new Map();
    jobs.forEach((item) => {
        opportunities.set(`Job:${item._id}`, item);
        if (normalizeApplicationType(item.type) === 'Internship') {
            opportunities.set(`Internship:${item._id}`, item);
        }
    });
    internships.forEach((item) => opportunities.set(`Internship:${item._id}`, item));

    return applications.map((application) => {
        const jobOpportunity = opportunities.get(`Job:${application.jobOrInternshipId}`);
        const type = normalizeApplicationType(application.type) === 'Internship' ||
            normalizeApplicationType(jobOpportunity?.type) === 'Internship'
            ? 'Internship'
            : 'Job';

        return {
            ...application,
            type,
            status: application.status === 'Reviewing'
                ? 'In Review'
                : application.status === 'Accepted'
                    ? 'Offer'
                    : application.status,
            opportunity: opportunities.get(`${type}:${application.jobOrInternshipId}`) || null
        };
    });
};

const renderApplications = async (req, res, selectedApplication = null) => {
    const applications = await getApplicationsForUser(req.user._id);
    res.render('applications', {
        user: req.user,
        path: '/applications',
        applications,
        selectedApplication: selectedApplication
            ? applications.find((application) => String(application._id) === String(selectedApplication._id))
            : null
    });
};

export const getApplicationsPage = async (req, res, next) => {
    try {
        await renderApplications(req, res);
    } catch (error) {
        next(error);
    }
};

export const getApplicationDetail = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).send('Application not found.');
        }
        const application = await Application.findOne({
            _id: req.params.id,
            userId: req.user._id
        }).lean();
        if (!application) {
            return res.status(404).send('Application not found.');
        }
        await renderApplications(req, res, application);
    } catch (error) {
        next(error);
    }
};

export const applyPosition = async (req, res, next) => {
    try {
        const { jobOrInternshipId, type } = req.body;
        const reference = typeof jobOrInternshipId === 'string' ? jobOrInternshipId.trim() : '';
        if (!reference || !['Job', 'Internship'].includes(type)) {
            return res.status(400).json({ message: 'A valid opportunity and type are required.' });
        }
        let opportunity = type === 'Job'
            ? await findOpportunityByReference(Job, reference)
            : await findOpportunityByReference(Internship, reference);
        if (!opportunity && type === 'Internship') {
            const legacyOpportunity = await findOpportunityByReference(Job, reference);
            if (legacyOpportunity && normalizeApplicationType(legacyOpportunity.type) === 'Internship') {
                opportunity = legacyOpportunity;
            }
        }
        if (!opportunity) {
            return res.status(404).json({ message: 'The selected opportunity was not found.' });
        }
        const opportunityId = opportunity._id;
        const existingApplication = await Application.findOne({
            userId: req.user._id,
            jobOrInternshipId: opportunityId,
            type
        });
        if (existingApplication) {
            return res.status(409).json({ message: 'You have already applied to this opportunity.' });
        }
        const application = await Application.create({
            userId: req.user._id,
            jobOrInternshipId: opportunityId,
            type
        });
        res.status(201).json({ message: 'Application submitted successfully.', application });
    } catch (error) {
        next(error);
    }
};

export const updateApplicationStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!mongoose.isValidObjectId(id) || !APPLICATION_STATUSES.includes(status)) {
            return res.status(400).json({ message: 'A valid application and status are required.' });
        }

        const application = await Application.findOneAndUpdate(
            { _id: id, userId: req.user._id },
            { $set: { status } },
            { new: true, runValidators: true }
        );
        if (!application) {
            return res.status(404).json({ message: 'Application not found.' });
        }

        return res.json({ message: 'Application status updated.', application });
    } catch (error) {
        return next(error);
    }
};

export const withdrawApplication = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: 'A valid application is required.' });
        }

        const application = await Application.findOneAndDelete({
            _id: id,
            userId: req.user._id
        });
        if (!application) {
            return res.status(404).json({ message: 'Application not found.' });
        }

        return res.json({ message: 'Application removed from your tracker.' });
    } catch (error) {
        return next(error);
    }
};
