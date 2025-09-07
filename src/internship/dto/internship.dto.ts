export class InternshipDto {
  company: string;
  role: string;
  locations: string[];
  applyUrls: string[];
  ageLabel?: string;

  constructor(
    company: string,
    role: string,
    locations: string[],
    applyUrls: string[],
    ageLabel?: string,
  ) {
    this.company = company;
    this.role = role;
    this.locations = locations;
    this.applyUrls = applyUrls;
    this.ageLabel = ageLabel;
  }
}

export class InternshipChangeDto {
  internship: InternshipDto;
  changeType: 'created' | 'updated';
  fingerprint: string;
  contentHash: string;

  constructor(
    internship: InternshipDto,
    changeType: 'created' | 'updated',
    fingerprint: string,
    contentHash: string,
  ) {
    this.internship = internship;
    this.changeType = changeType;
    this.fingerprint = fingerprint;
    this.contentHash = contentHash;
  }
}

export class ParsedInternshipRow {
  company: string;
  role: string;
  location: string;
  applicationUrl: string;
  ageLabel?: string;

  constructor(
    company: string,
    role: string,
    location: string,
    applicationUrl: string,
    ageLabel?: string,
  ) {
    this.company = company;
    this.role = role;
    this.location = location;
    this.applicationUrl = applicationUrl;
    this.ageLabel = ageLabel;
  }
}
