"""Idempotent seed command creating sample leads across all 4 pipelines."""

from django.core.management.base import BaseCommand

from apps.leads.models import LeadPipeline
from apps.leads.services import create_or_get_lead

SAMPLE_LEADS = [
    # WEBINAR
    {
        "phone": "+91 98765 43210",
        "full_name": "Aarav Sharma",
        "location": "Jaipur, Rajasthan",
        "father_name": "Rajesh Sharma",
        "mother_name": "Sunita Sharma",
        "notes": "Attended full Sunday career counseling webinar; interested in B.Tech CS.",
        "pipeline": LeadPipeline.WEBINAR,
        "assigned_rep": "Priya Nair",
    },
    {
        "phone": "09820112233",
        "full_name": "Ananya Iyer",
        "location": "Mumbai, Maharashtra",
        "father_name": "Venkatesh Iyer",
        "mother_name": "Lakshmi Iyer",
        "notes": "Asked about scholarship cutoffs during webinar Q&A.",
        "pipeline": LeadPipeline.WEBINAR,
        "assigned_rep": "Rohan Kulkarni",
    },
    {
        "phone": "919845098450",
        "full_name": "Vikram Reddy",
        "location": "Hyderabad, Telangana",
        "father_name": "",
        "mother_name": "",
        "notes": "Requested webinar recording and fee brochure on WhatsApp.",
        "pipeline": LeadPipeline.WEBINAR,
        "assigned_rep": "Priya Nair",
    },
    # SEMINAR
    {
        "phone": "9811122334",
        "full_name": "Sneha Verma",
        "location": "Lucknow, Uttar Pradesh",
        "father_name": "Anil Verma",
        "mother_name": "Kavita Verma",
        "notes": "Met at city education seminar; parents want a weekend callback.",
        "pipeline": LeadPipeline.SEMINAR,
        "assigned_rep": "Amit Deshmukh",
    },
    {
        "phone": "+91-97654-32109",
        "full_name": "Karan Malhotra",
        "location": "Chandigarh",
        "father_name": "Suresh Malhotra",
        "mother_name": "",
        "notes": "Collected brochure at Chandigarh career seminar desk.",
        "pipeline": LeadPipeline.SEMINAR,
        "assigned_rep": "Rohan Kulkarni",
    },
    {
        "phone": "09444012345",
        "full_name": "Divya Krishnan",
        "location": "Chennai, Tamil Nadu",
        "father_name": "Krishnan S",
        "mother_name": "Meera Krishnan",
        "notes": "Shortlisted for campus tour after seminar follow-up.",
        "pipeline": LeadPipeline.SEMINAR,
        "assigned_rep": "Priya Nair",
    },
    # META_ADS
    {
        "phone": "9900112233",
        "full_name": "Siddharth Joshi",
        "location": "Pune, Maharashtra",
        "father_name": "",
        "mother_name": "",
        "notes": "Submitted Instagram lead form for Data Science program.",
        "pipeline": LeadPipeline.META_ADS,
        "assigned_rep": "Amit Deshmukh",
    },
    {
        "phone": "+91 96500 54321",
        "full_name": "Megha Gupta",
        "location": "New Delhi",
        "father_name": "Sanjay Gupta",
        "mother_name": "Neha Gupta",
        "notes": "Clicked Facebook retargeting ad; asked about hostel availability.",
        "pipeline": LeadPipeline.META_ADS,
        "assigned_rep": "Neha Kapoor",
    },
    {
        "phone": "919830067890",
        "full_name": "Ritvik Chatterjee",
        "location": "Kolkata, West Bengal",
        "father_name": "Debashish Chatterjee",
        "mother_name": "",
        "notes": "Meta lead form; prefers calls after 6 PM IST.",
        "pipeline": LeadPipeline.META_ADS,
        "assigned_rep": "Neha Kapoor",
    },
    # COLLEGE_ADMISSION
    {
        "phone": "9886077889",
        "full_name": "Pooja Patel",
        "location": "Ahmedabad, Gujarat",
        "father_name": "Mahesh Patel",
        "mother_name": "Rekha Patel",
        "notes": "Direct admission inquiry; scored 92% in Class 12 PCM.",
        "pipeline": LeadPipeline.COLLEGE_ADMISSION,
        "assigned_rep": "Rohan Kulkarni",
    },
    {
        "phone": "09740099887",
        "full_name": "Arjun Menon",
        "location": "Kochi, Kerala",
        "father_name": "Ramesh Menon",
        "mother_name": "Geetha Menon",
        "notes": "Application submitted; waiting for counseling slot confirmation.",
        "pipeline": LeadPipeline.COLLEGE_ADMISSION,
        "assigned_rep": "Amit Deshmukh",
    },
    {
        "phone": "+91 95350 44556",
        "full_name": "Nandini Rao",
        "location": "Bengaluru, Karnataka",
        "father_name": "Prakash Rao",
        "mother_name": "Anuradha Rao",
        "notes": "Transferred from walk-in admission desk; documents verified.",
        "pipeline": LeadPipeline.COLLEGE_ADMISSION,
        "assigned_rep": "Neha Kapoor",
    },
]


class Command(BaseCommand):
    help = "Seed sample leads across all 4 acquisition pipelines (idempotent)."

    def handle(self, *args, **options) -> None:
        created_count = 0
        existing_count = 0

        for payload in SAMPLE_LEADS:
            _, created = create_or_get_lead(**payload)
            if created:
                created_count += 1
            else:
                existing_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"seed_leads complete: {created_count} created, {existing_count} already existed."
            )
        )
