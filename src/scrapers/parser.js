/**
 * Profile Parser
 * Transforms LinkedIn's Voyager API response into our standardized JSON schema
 *
 * Supports both the legacy `profileView` format and the newer `identity/dash/profiles` format.
 * The dash endpoint returns data in a normalized format with `elements` and `included` arrays.
 */

const logger = require('../utils/logger');

/**
 * Parse LinkedIn profile data from Voyager API response.
 * Auto-detects whether the response is from the legacy or dash endpoint.
 */
function parseProfile(data) {
  if (!data) {
    throw new Error('No profile data to parse');
  }

  try {
    // Detect response format and extract profile data accordingly
    const { profile, contactInfo } = extractProfileFromResponse(data);

    const parsed = {
      success: true,
      data: {
        profile: {
          id: profile?.publicIdentifier || profile?.miniProfile?.publicIdentifier || null,
          firstName: resolveLocalizedField(profile?.firstName) || profile?.miniProfile?.firstName || null,
          lastName: resolveLocalizedField(profile?.lastName) || profile?.miniProfile?.lastName || null,
          fullName: buildFullName(profile),
          headline: resolveLocalizedField(profile?.headline) || profile?.miniProfile?.occupation || null,
          location: parseLocation(profile?.geoLocation || profile?.location || profile?.miniProfile?.geoLocation),
          profileImage: {
            url: extractProfileImageUrl(profile),
            alt: `${resolveLocalizedField(profile?.firstName) || 'Profile'} ${resolveLocalizedField(profile?.lastName) || 'User'} photo`,
          },
          backgroundImage: extractBackgroundImageUrl(profile),
          about: resolveLocalizedField(profile?.summary) || null,
          publicIdentifier: profile?.publicIdentifier || profile?.miniProfile?.publicIdentifier || null,
          websiteUrl: extractWebsiteUrl(contactInfo?.websites || contactInfo?.websiteUrls),
        },
        experience: parseExperience(profile?.experience || profile?.positionView?.elements || []),
        education: parseEducation(profile?.education || profile?.educationView?.elements || []),
        skills: parseSkills(profile?.skills || profile?.skillView?.elements || []),
        certifications: parseCertifications(profile?.certifications || contactInfo?.certifications || []),
        languages: parseLanguages(profile?.languages || contactInfo?.languages || []),
      },
      metadata: {
        requestId: generateRequestId(),
        scrapedAt: new Date().toISOString(),
        cacheHit: false,
      },
    };

    logger.info('Profile parsed successfully');
    return parsed;
  } catch (error) {
    logger.error('Profile parsing failed', { error: error.message });
    throw new Error(`Failed to parse profile: ${error.message}`);
  }
}

/**
 * Extract profile data from different API response formats.
 *
 * The dash endpoint returns a normalized format:
 * {
 *   data: { ... },
 *   included: [ ... entities ... ],
 *   elements: [ ... ]
 * }
 *
 * The legacy endpoint returned:
 * {
 *   data: { profile: { ... } }
 * }
 */
function extractProfileFromResponse(data) {
  const rawData = data?.data || data;
  const contactInfo = data?.contactInfo || {};

  // Dash endpoint format: look for elements/included arrays
  if (rawData?.elements && Array.isArray(rawData.elements)) {
    const profile = rawData.elements[0] || {};
    // Merge included entities for richer data
    const included = rawData.included || [];
    return {
      profile: mergeIncludedData(profile, included),
      contactInfo,
    };
  }

  // Dash format variant: top-level elements
  if (Array.isArray(rawData?.included)) {
    // Find the primary profile entity in included
    const profileEntity = rawData.included.find(
      (entity) =>
        entity.$type === 'com.linkedin.voyager.dash.identity.profile.Profile' ||
        entity.$type === 'com.linkedin.voyager.identity.profile.Profile' ||
        entity?.publicIdentifier
    );

    if (profileEntity) {
      return {
        profile: mergeIncludedData(profileEntity, rawData.included),
        contactInfo,
      };
    }
  }

  // Legacy profileView format
  if (rawData?.profile) {
    return {
      profile: rawData.profile,
      contactInfo,
    };
  }

  // Fallback: treat the entire data as the profile
  return {
    profile: rawData,
    contactInfo,
  };
}

/**
 * Merge related entities from the `included` array into the profile object.
 * The dash endpoint returns denormalized data — related entities (positions,
 * education, etc.) are in the `included` array and referenced by URN.
 */
function mergeIncludedData(profile, included) {
  if (!included || !Array.isArray(included)) return profile;

  const merged = { ...profile };

  // Extract positions/experience
  const positions = included.filter(
    (entity) =>
      entity.$type === 'com.linkedin.voyager.dash.identity.profile.Position' ||
      entity.$type === 'com.linkedin.voyager.identity.profile.Position'
  );
  if (positions.length > 0) {
    merged.experience = positions;
  }

  // Extract education
  const education = included.filter(
    (entity) =>
      entity.$type === 'com.linkedin.voyager.dash.identity.profile.Education' ||
      entity.$type === 'com.linkedin.voyager.identity.profile.Education'
  );
  if (education.length > 0) {
    merged.education = education;
  }

  // Extract skills
  const skills = included.filter(
    (entity) =>
      entity.$type === 'com.linkedin.voyager.dash.identity.profile.Skill' ||
      entity.$type === 'com.linkedin.voyager.identity.profile.Skill'
  );
  if (skills.length > 0) {
    merged.skills = skills;
  }

  // Extract certifications
  const certifications = included.filter(
    (entity) =>
      entity.$type === 'com.linkedin.voyager.dash.identity.profile.Certification' ||
      entity.$type === 'com.linkedin.voyager.identity.profile.Certification'
  );
  if (certifications.length > 0) {
    merged.certifications = certifications;
  }

  // Extract languages
  const languages = included.filter(
    (entity) =>
      entity.$type === 'com.linkedin.voyager.dash.identity.profile.Language' ||
      entity.$type === 'com.linkedin.voyager.identity.profile.Language'
  );
  if (languages.length > 0) {
    merged.languages = languages;
  }

  // Extract miniProfile if present
  const miniProfile = included.find(
    (entity) =>
      entity.$type === 'com.linkedin.voyager.identity.shared.MiniProfile' ||
      entity.$type === 'com.linkedin.voyager.dash.identity.profile.MiniProfile'
  );
  if (miniProfile) {
    merged.miniProfile = miniProfile;
  }

  return merged;
}

/**
 * Resolve a localized field from LinkedIn's multi-locale format.
 * LinkedIn fields can be:
 *   - A plain string: "John"
 *   - An object with a localized string: { localized: "John" }
 *   - An object with locale keys: { localized: { en_US: "John" } }
 *   - An object with a text field: { text: "John" }
 */
function resolveLocalizedField(field) {
  if (!field) return null;
  if (typeof field === 'string') return field;
  if (field.localized !== undefined) {
    if (typeof field.localized === 'string') return field.localized;
    if (typeof field.localized === 'object' && field.localized !== null) {
      // Return the first available locale value
      const values = Object.values(field.localized);
      return values[0] || null;
    }
    return null;
  }
  if (field.text) return field.text;
  return null;
}

/**
 * Build full name from profile data
 */
function buildFullName(profile) {
  const firstName = resolveLocalizedField(profile?.firstName) || profile?.miniProfile?.firstName;
  const lastName = resolveLocalizedField(profile?.lastName) || profile?.miniProfile?.lastName;

  if (firstName && lastName) return `${firstName} ${lastName}`;
  if (profile?.fullName) return resolveLocalizedField(profile.fullName);
  return firstName || lastName || null;
}

/**
 * Extract profile image URL from various response formats
 */
function extractProfileImageUrl(profile) {
  // Dash format: picture.rootUrl + picture.artifacts
  if (profile?.profilePicture?.displayImageReference?.vectorImage) {
    const vectorImage = profile.profilePicture.displayImageReference.vectorImage;
    if (vectorImage.rootUrl && vectorImage.artifacts?.length > 0) {
      // Get the largest artifact
      const largest = vectorImage.artifacts[vectorImage.artifacts.length - 1];
      return `${vectorImage.rootUrl}${largest.fileIdentifyingUrlPathSegment}`;
    }
  }

  // Legacy format
  if (profile?.profilePicture?.picture?.L) {
    return profile.profilePicture.picture.L;
  }

  // MiniProfile format
  if (profile?.miniProfile?.picture) {
    const pic = profile.miniProfile.picture;
    if (pic['com.linkedin.common.VectorImage']) {
      const vecImg = pic['com.linkedin.common.VectorImage'];
      if (vecImg.rootUrl && vecImg.artifacts?.length > 0) {
        const largest = vecImg.artifacts[vecImg.artifacts.length - 1];
        return `${vecImg.rootUrl}${largest.fileIdentifyingUrlPathSegment}`;
      }
    }
  }

  return null;
}

/**
 * Extract background image URL
 */
function extractBackgroundImageUrl(profile) {
  if (profile?.backgroundPicture?.displayImageReference?.vectorImage) {
    const vectorImage = profile.backgroundPicture.displayImageReference.vectorImage;
    if (vectorImage.rootUrl && vectorImage.artifacts?.length > 0) {
      const largest = vectorImage.artifacts[vectorImage.artifacts.length - 1];
      return `${vectorImage.rootUrl}${largest.fileIdentifyingUrlPathSegment}`;
    }
  }

  // Legacy format
  if (profile?.backgroundImage?.picture?.picture?.L) {
    return profile.backgroundImage.picture.picture.L;
  }
  if (profile?.backgroundImage?.picture?.L) {
    return profile.backgroundImage.picture.L;
  }

  return null;
}

/**
 * Parse location object
 */
function parseLocation(location) {
  if (!location) return null;

  // Dash format: geoLocation has a geo field with countryName, city, etc.
  if (location?.geo) {
    return {
      city: location.geo.city || null,
      state: location.geo.state || null,
      country: location.geo.countryName || location.geo.country || null,
      full: location.geo.defaultLocalizedName || location.geo.defaultLocalizedNameWithoutCountryName || null,
    };
  }

  // Legacy format with localized sub-object
  const localized = location?.localized || {};
  return {
    city: localized?.city || location?.city || null,
    state: localized?.state || location?.state || null,
    country: localized?.country || location?.countryName || null,
    full: localized?.geo?.unitedStates || localized?.geo?.country || location?.defaultLocalizedName || null,
  };
}

/**
 * Parse experience array
 */
function parseExperience(experience) {
  if (!Array.isArray(experience)) return [];

  return experience.map((exp) => ({
    id: exp?.entityUrn || exp?.id || null,
    title: resolveLocalizedField(exp?.title) || null,
    company: resolveLocalizedField(exp?.companyName) || exp?.company?.name || null,
    companyId: exp?.company?.universalName || exp?.companyUrn || null,
    location: resolveLocalizedField(exp?.locationName) || resolveLocalizedField(exp?.location) || null,
    description: resolveLocalizedField(exp?.description) || null,
    startDate: exp?.dateRange?.start || exp?.timePeriod?.startDate || exp?.startDate
      ? {
        month: (exp?.dateRange?.start || exp?.timePeriod?.startDate || exp?.startDate)?.month,
        year: (exp?.dateRange?.start || exp?.timePeriod?.startDate || exp?.startDate)?.year,
      }
      : null,
    endDate: exp?.dateRange?.end || exp?.timePeriod?.endDate || exp?.endDate
      ? {
        month: (exp?.dateRange?.end || exp?.timePeriod?.endDate || exp?.endDate)?.month,
        year: (exp?.dateRange?.end || exp?.timePeriod?.endDate || exp?.endDate)?.year,
      }
      : null,
    isCurrent: !exp?.dateRange?.end && !exp?.timePeriod?.endDate && !exp?.endDate,
    companyUrl: exp?.companyUrl || null,
    duration: resolveLocalizedField(exp?.durationText) || null,
  }));
}

/**
 * Parse education array
 */
function parseEducation(education) {
  if (!Array.isArray(education)) return [];

  return education.map((edu) => ({
    id: edu?.entityUrn || edu?.id || null,
    school: resolveLocalizedField(edu?.schoolName) || edu?.school?.name || null,
    degree: resolveLocalizedField(edu?.degreeName) || null,
    fieldOfStudy: resolveLocalizedField(edu?.fieldOfStudy) || null,
    startDate: edu?.dateRange?.start || edu?.timePeriod?.startDate || edu?.startDate
      ? { year: (edu?.dateRange?.start || edu?.timePeriod?.startDate || edu?.startDate)?.year }
      : null,
    endDate: edu?.dateRange?.end || edu?.timePeriod?.endDate || edu?.endDate
      ? { year: (edu?.dateRange?.end || edu?.timePeriod?.endDate || edu?.endDate)?.year }
      : null,
    grade: resolveLocalizedField(edu?.grade) || null,
    activities: resolveLocalizedField(edu?.activities) || null,
    schoolUrl: edu?.schoolUrl || null,
  }));
}

/**
 * Parse skills array
 */
function parseSkills(skills) {
  if (!Array.isArray(skills)) return [];

  return skills.map((skill) => ({
    name: resolveLocalizedField(skill?.name) || null,
    endorsementCount: skill?.endorsementCount || 0,
  }));
}

/**
 * Parse certifications array
 */
function parseCertifications(certifications) {
  if (!Array.isArray(certifications)) return [];

  return certifications.map((cert) => ({
    name: resolveLocalizedField(cert?.name) || null,
    issuer: resolveLocalizedField(cert?.authority?.name) || cert?.authority || null,
    issueDate: cert?.dateRange?.start || cert?.startDate
      ? {
        month: (cert?.dateRange?.start || cert?.startDate)?.month,
        year: (cert?.dateRange?.start || cert?.startDate)?.year,
      }
      : null,
    expirationDate: cert?.dateRange?.end || cert?.endDate
      ? {
        month: (cert?.dateRange?.end || cert?.endDate)?.month,
        year: (cert?.dateRange?.end || cert?.endDate)?.year,
      }
      : null,
    credentialUrl: cert?.url || null,
    credentialId: cert?.licenseNumber || null,
  }));
}

/**
 * Parse languages array
 */
function parseLanguages(languages) {
  if (!Array.isArray(languages)) return [];

  return languages.map((lang) => {
    const proficiencyMap = {
      'FULL_PROFESSIONAL': 'FULL_PROFESSIONAL',
      'PROFESSIONAL': 'PROFESSIONAL',
      'LIMITED_WORKING': 'LIMITED_WORKING',
      'CONVERSATIONAL': 'CONVERSATIONAL',
      'ELEMENTARY': 'ELEMENTARY',
    };

    const proficiencyValue = resolveLocalizedField(lang?.proficiency) || lang?.proficiency;
    const mappedProficiency = proficiencyMap[proficiencyValue] || proficiencyValue;

    return {
      name: resolveLocalizedField(lang?.name) || resolveLocalizedField(lang?.language) || null,
      proficiency: mappedProficiency,
    };
  });
}

/**
 * Extract website URL from contact info
 */
function extractWebsiteUrl(websiteUrls) {
  if (!Array.isArray(websiteUrls)) return null;

  return websiteUrls[0]?.url || websiteUrls[0]?.canonicalizedUrl || null;
}

/**
 * Generate unique request ID
 */
function generateRequestId() {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
}

module.exports = {
  parseProfile,
  parseLocation,
  parseExperience,
  parseEducation,
  parseSkills,
  parseCertifications,
  parseLanguages,
  extractWebsiteUrl,
};
