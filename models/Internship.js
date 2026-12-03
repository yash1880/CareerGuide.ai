import mongoose from 'mongoose';

const internshipSchema = new mongoose.Schema({
    slug: { type: String, trim: true },
    title: { type: String, required: true },
    company: { type: String, required: true },
    stipend: { type: String, required: true },
    duration: { type: String, required: true },
    location: { type: String, required: true },
    description: { type: String, required: true }
}, { timestamps: true });

export default mongoose.model('Internship', internshipSchema);