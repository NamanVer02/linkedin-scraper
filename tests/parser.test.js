/**
 * Parser Tests
 * Tests for the LinkedIn profile parser module
 */

const {
  parseProfile,
  parseLocation,
  parseExperience,
  parseEducation,
  parseSkills,
  parseCertifications,
  parseLanguages,
} = require('../src/scrapers/parser');

describe('Profile Parser', () => {
  // Mock LinkedIn Voyager API response data
  const mockVoyagerData = {
    data: {
      profile: {
        publicIdentifier: 'johndoe',
        firstName: 'John',
        lastName: 'Doe',
        headline: { localized: 'Senior Software Engineer' },
        location: {
          localized: {
            city: 'San Francisco',
            state: 'CA',
            country: 'United States',
          },
        },
        profilePicture: {
          picture: {
            L: 'https://media.licdn.com/dms/image/v2/test.jpg',
          },
        },
        summary: { localized: 'Experienced software engineer specializing in backend development.' },
        experience: [
          {
            id: 'exp1',
            title: { localized: 'Senior Software Engineer' },
            companyName: 'Tech Corp',
            location: { localized: 'San Francisco, CA' },
            description: { localized: 'Building scalable APIs' },
            startDate: { month: 1, year: 2020 },
            endDate: null,
            isCurrent: true,
          },
        ],
        education: [
          {
            id: 'edu1',
            schoolName: 'Stanford University',
            degreeName: 'Bachelor of Science',
            fieldOfStudy: { localized: 'Computer Science' },
            startDate: { year: 2016 },
            endDate: { year: 2020 },
          },
        ],
        skills: [
          { name: { localized: 'JavaScript' }, endorsementCount: 42 },
          { name: { localized: 'Node.js' }, endorsementCount: 38 },
        ],
      },
    },
    contactInfo: {
      certifications: [
        {
          name: { localized: 'AWS Certified Solutions Architect' },
          authority: { name: { localized: 'Amazon Web Services' } },
          startDate: { month: 6, year: 2022 },
        },
      ],
      languages: [
        {
          language: { localized: 'English' },
          proficiency: 'NATIVE_OR_BILINGUAL',
        },
      ],
    },
  };

  test('should parse complete profile correctly', () => {
    const result = parseProfile(mockVoyagerData);

    expect(result.success).toBe(true);
    expect(result.data.profile.firstName).toBe('John');
    expect(result.data.profile.lastName).toBe('Doe');
    expect(result.data.profile.headline).toBe('Senior Software Engineer');
    expect(result.data.profile.publicIdentifier).toBe('johndoe');
    expect(result.data.experience).toHaveLength(1);
    expect(result.data.education).toHaveLength(1);
    expect(result.data.skills).toHaveLength(2);
    expect(result.data.certifications).toHaveLength(1);
    expect(result.data.languages).toHaveLength(1);
  });

  test('should parse location correctly', () => {
    const location = parseLocation(mockVoyagerData.data.profile.location);

    expect(location.city).toBe('San Francisco');
    expect(location.state).toBe('CA');
    expect(location.country).toBe('United States');
  });

  test('should parse experience correctly', () => {
    const experience = parseExperience(mockVoyagerData.data.profile.experience);

    expect(experience).toHaveLength(1);
    expect(experience[0].title).toBe('Senior Software Engineer');
    expect(experience[0].company).toBe('Tech Corp');
    expect(experience[0].isCurrent).toBe(true);
  });

  test('should parse education correctly', () => {
    const education = parseEducation(mockVoyagerData.data.profile.education);

    expect(education).toHaveLength(1);
    expect(education[0].school).toBe('Stanford University');
    expect(education[0].degree).toBe('Bachelor of Science');
    expect(education[0].fieldOfStudy).toBe('Computer Science');
  });

  test('should parse skills correctly', () => {
    const skills = parseSkills(mockVoyagerData.data.profile.skills);

    expect(skills).toHaveLength(2);
    expect(skills[0].name).toBe('JavaScript');
    expect(skills[0].endorsementCount).toBe(42);
  });

  test('should parse certifications correctly', () => {
    const certs = parseCertifications(mockVoyagerData.contactInfo.certifications);

    expect(certs).toHaveLength(1);
    expect(certs[0].name).toBe('AWS Certified Solutions Architect');
    expect(certs[0].issuer).toBe('Amazon Web Services');
  });

  test('should parse languages correctly', () => {
    const languages = parseLanguages(mockVoyagerData.contactInfo.languages);

    expect(languages).toHaveLength(1);
    expect(languages[0].name).toBe('English');
  });

  test('should handle empty or missing data gracefully', () => {
    const emptyResult = parseProfile({ data: { profile: {} } });

    expect(emptyResult.success).toBe(true);
    expect(emptyResult.data.profile.firstName).toBeNull();
    expect(emptyResult.data.experience).toEqual([]);
    expect(emptyResult.data.education).toEqual([]);
    expect(emptyResult.data.skills).toEqual([]);
  });
});
