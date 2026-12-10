"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  HandCoins,
  Leaf,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { api } from "../../lib/api";

interface RegistrationRole {
  value: string;
  label: string;
}

const rolePresentation: Record<
  string,
  { translationKey: string; icon: React.ElementType }
> = {
  JobSeeker: { translationKey: "JobSeeker", icon: Users },
  Employer: { translationKey: "Employer", icon: Building2 },
  Entrepreneur: { translationKey: "Entrepreneur", icon: Leaf },
  Funder: { translationKey: "Funder", icon: HandCoins },
  TrainingProvider: { translationKey: "TrainingProvider", icon: UserPlus },
};

interface District {
  id: string;
  nameEn: string;
  nameSi?: string;
  nameTa?: string;
}

const serverErrorKeys: Record<string, string> = {
  "You must accept the Terms of Service and Privacy Notice to register.":
    "registration.validation.acceptTerms",
  "Full name, email, password, password confirmation, and date of birth are required.":
    "registration.validation.requiredFields",
  "Password must be at least 8 characters long.":
    "registration.validation.passwordMin",
  "Password and confirmation do not match.":
    "registration.validation.passwordMismatch",
  "An account with this email address already exists.":
    "registration.validation.emailExists",
  "Only one role may be selected during registration.":
    "registration.validation.invalidRole",
  "The selected role is disabled or cannot be self-registered. Verifier and Admin accounts are created by an administrator.":
    "registration.validation.invalidRole",
  "Company or business name is required for Employer registration.":
    "registration.validation.companyRequired",
  "Skills are required for Job Seeker registration.":
    "registration.validation.skillsRequired",
  "Funder account type must be INDIVIDUAL or ORGANIZATION.":
    "registration.validation.funderAccountType",
  "Date of birth must be a valid date.":
    "registration.validation.invalidDate",
  "Failed to complete registration": "registration.errors.submitFailed",
  "An unexpected network or server error occurred":
    "registration.errors.submitFailed",
};

export default function RegisterPage() {
  const { register } = useAuth();
  const { locale, t } = useLanguage();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [role, setRole] = useState("");
  const [registrationRoles, setRegistrationRoles] = useState<
    RegistrationRole[]
  >([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [form, setForm] = useState<Record<string, string>>({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    dateOfBirth: "",
    phone: "",
    districtId: "",
    skills: "",
    experienceYears: "0",
    educationQualifications: "",
    preferredCategories: "",
    preferredLocations: "",
    expectedSalary: "",
    companyName: "",
    companyDescription: "",
    industry: "",
    businessAddress: "",
    contactPhone: "",
    website: "",
    businessRegNumber: "",
    businessName: "",
    businessCategory: "",
    businessIdea: "",
    businessStage: "IDEA",
    fundingRequirement: "",
    skillsExperience: "",
    accountType: "ORGANIZATION",
    organizationName: "",
    organizationType: "NGO",
    fundingInterests: "",
    focusSectors: "",
    focusDistricts: "",
    institutionName: "",
    trainingCategories: "",
    coursesOffered: "",
    accreditation: "",
    trainingLocation: "",
    providerWebsite: "",
    providerPhone: "",
  });
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [registrationSucceeded, setRegistrationSucceeded] = useState(false);

  useEffect(() => {
    if (!registrationSucceeded) return;
    const timeoutId = window.setTimeout(() => {
      setRegistrationSucceeded(false);
      router.push("/jobs");
    }, 4000);
    return () => window.clearTimeout(timeoutId);
  }, [registrationSucceeded, router]);

  useEffect(() => {
    api
      .get<{ districts: District[] }>("/master/districts")
      .then((response) => setDistricts(response.districts || []))
      .catch(() => setError("registration.errors.districts"));

    api
      .get<{ roles: RegistrationRole[] }>("/auth/register")
      .then((response) => {
        const availableRoles = response.roles || [];
        setRegistrationRoles(availableRoles);
        setRole(availableRoles[0]?.value || "");
        if (availableRoles.length === 0) {
          setError("registration.errors.unavailable");
        }
      })
      .catch(() => setError("registration.errors.roles"));
  }, []);

  const update = (field: string, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-100";
  const labelClass =
    "mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-700";
  const areaClass =
    "w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-100";

  const roleName = (value: string) => {
    const presentation = rolePresentation[value];
    return t(
      `registration.roles.${presentation?.translationKey || "other"}.name`,
      t("registration.roles.other.name")
    );
  };
  const roleDescription = (value: string) => {
    const presentation = rolePresentation[value];
    return t(
      `registration.roles.${presentation?.translationKey || "other"}.description`,
      t("registration.roles.other.description")
    );
  };

  const validate = () => {
    if (step === 2) {
      if (
        !form.fullName.trim() ||
        !form.email.trim() ||
        !form.password ||
        !form.confirmPassword ||
        !form.dateOfBirth ||
        !form.districtId
      ) {
        return "registration.validation.requiredFields";
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        return "registration.validation.invalidEmail";
      }
      if (form.password.length < 8) {
        return "registration.validation.passwordMin";
      }
      if (form.password !== form.confirmPassword) {
        return "registration.validation.passwordMismatch";
      }
      const dateOfBirth = new Date(`${form.dateOfBirth}T00:00:00`);
      if (Number.isNaN(dateOfBirth.getTime())) {
        return "registration.validation.invalidDate";
      }
      if (dateOfBirth > new Date()) {
        return "registration.validation.futureDate";
      }
    }
    if (step === 3 && role === "JobSeeker" && !form.skills.trim()) {
      return "registration.validation.skillsRequired";
    }
    if (
      step === 3 &&
      role === "Employer" &&
      !form.companyName.trim()
    ) {
      return "registration.validation.companyRequired";
    }
    if (
      step === 3 &&
      role === "TrainingProvider" &&
      !form.institutionName.trim()
    ) {
      return "registration.validation.institutionRequired";
    }
    return null;
  };

  const next = () => {
    if (step === 1 && !role) {
      setError("registration.validation.chooseRole");
      return;
    }
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setStep((current) => Math.min(4, current + 1));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!role) {
      setError("registration.validation.chooseRole");
      return;
    }
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!termsAccepted) {
      setError("registration.validation.acceptTerms");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await register({
        fullName: form.fullName,
        email: form.email,
        password: form.password,
        confirmPassword: form.confirmPassword,
        dateOfBirth: form.dateOfBirth,
        phone: form.phone,
        districtId: form.districtId,
        roles: [role],
        preferredLanguage: locale,
        termsAccepted,
        jobSeekerProfile: role === "JobSeeker" ? form : undefined,
        employerProfile:
          role === "Employer"
            ? {
                companyName: form.companyName,
                description: form.companyDescription,
                industry: form.industry,
                businessAddress: form.businessAddress,
                contactPhone: form.contactPhone,
                website: form.website,
                businessRegNumber: form.businessRegNumber,
              }
            : undefined,
        entrepreneurProfile:
          role === "Entrepreneur"
            ? {
                businessName: form.businessName,
                businessCategory: form.businessCategory,
                businessIdea: form.businessIdea,
                businessStage: form.businessStage,
                fundingRequirement: form.fundingRequirement,
                skillsExperience: form.skillsExperience,
              }
            : undefined,
        funderProfile:
          role === "Funder"
            ? {
                accountType: form.accountType,
                organizationName: form.organizationName,
                organizationType: form.organizationType,
                fundingInterests: form.fundingInterests,
                focusSectors: form.focusSectors,
                focusDistricts: form.focusDistricts,
              }
            : undefined,
        trainingProviderProfile:
          role === "TrainingProvider"
            ? {
                institutionName: form.institutionName,
                trainingCategories: form.trainingCategories,
                coursesOffered: form.coursesOffered,
                accreditation: form.accreditation,
                trainingLocation: form.trainingLocation,
                contactPhone: form.providerPhone,
                website: form.providerWebsite,
              }
            : undefined,
      });
      setRegistrationSucceeded(true);
    } catch (registrationError) {
      const message =
        registrationError instanceof Error ? registrationError.message : "";
      setError(
        serverErrorKeys[message] ||
          (message.endsWith(" must be a valid number.")
            ? "registration.validation.invalidNumber"
            : "registration.errors.submitFailed")
      );
    } finally {
      setLoading(false);
    }
  };

  const field = (
    key: string,
    labelKey: string,
    type = "text",
    required = false,
    extra = "",
    placeholderKey?: string
  ) => (
    <label className={extra}>
      <span className={labelClass}>
        {t(`registration.fields.${labelKey}`)}{" "}
        {required ? "*" : <em className="font-normal normal-case">({t("registration.optional")})</em>}
      </span>
      <input
        type={type}
        required={required}
        min={type === "number" ? "0" : undefined}
        className={inputClass}
        value={
          key === "businessStage" &&
          locale !== "en" &&
          form[key] === "IDEA"
            ? t("registration.businessStages.idea")
            : form[key] || ""
        }
        onChange={(event) => update(key, event.target.value)}
        placeholder={
          placeholderKey ? t(`registration.placeholders.${placeholderKey}`) : ""
        }
      />
    </label>
  );

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-2 text-center">
        <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-xl bg-primary-50 text-primary-800">
          <UserPlus size={17} />
        </span>
        <h1 className="mt-1 text-lg font-semibold tracking-tight text-slate-950 sm:text-xl">
          {t("registration.title")}
        </h1>
        <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
          {t("registration.description")}
        </p>
      </div>

      <div
        className="mb-1 grid grid-cols-4 gap-2"
        aria-label={t("registration.progressLabel")}
      >
        {["accountType", "accountDetails", "yourProfile", "finish"].map(
          (stepKey, index) => (
            <div
              key={stepKey}
              className={`rounded-full px-2 py-1.5 text-center text-[10px] font-semibold sm:text-[11px] ${
                index + 1 <= step
                  ? "bg-primary-700 text-white"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <span className="hidden sm:inline">{index + 1}. </span>
              {t(`registration.steps.${stepKey}`)}
            </div>
          )
        )}
      </div>

      <form onSubmit={submit} noValidate className="surface-card p-3 sm:p-3.5">
        {error && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
          >
            {t(error)}
          </div>
        )}

        {step === 1 && (
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              {t("registration.accountTypeHeading")}
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              {t("registration.accountTypeDescription")}
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {registrationRoles.map(({ value }) => {
                const presentation = rolePresentation[value];
                const Icon = presentation?.icon || UserPlus;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setRole(value);
                      setError(null);
                    }}
                    className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition ${
                      role === value
                        ? "border-primary-600 bg-primary-50 ring-2 ring-primary-100"
                        : "border-slate-200 hover:border-primary-300 hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-primary-700 shadow-sm">
                      <Icon size={17} />
                    </span>
                    <span>
                      <span className="block font-semibold text-slate-900">
                        {roleName(value)}
                      </span>
                      <span className="mt-1 block text-xs leading-4 text-slate-500">
                        {roleDescription(value)}
                      </span>
                    </span>
                    {role === value && (
                      <Check
                        className="ml-auto shrink-0 text-primary-700"
                        size={18}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                {t("registration.accountDetailsHeading")}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {t("registration.nicNotice")}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("fullName", "fullName", "text", true, "", "fullName")}
              {field("email", "email", "email", true, "", "email")}
              {field("password", "password", "password", true, "", "password")}
              {field(
                "confirmPassword",
                "confirmPassword",
                "password",
                true,
                "",
                "confirmPassword"
              )}
              {field(
                "dateOfBirth",
                "dateOfBirth",
                "date",
                true,
                "",
                "dateOfBirth"
              )}
              <label>
                <span className={labelClass}>
                  {t("registration.fields.district")} *
                </span>
                <select
                  required
                  className={inputClass}
                  value={form.districtId}
                  onChange={(event) => update("districtId", event.target.value)}
                >
                  <option value="">{t("registration.selectDistrict")}</option>
                  {districts.map((district) => (
                    <option key={district.id} value={district.id}>
                      {locale === "si"
                        ? district.nameSi || district.nameEn
                        : locale === "ta"
                          ? district.nameTa || district.nameEn
                          : district.nameEn}
                    </option>
                  ))}
                </select>
              </label>
              {field("phone", "phone", "tel", false, "", "phone")}
            </div>
            <p className="text-xs text-slate-500">
              {t("registration.passwordRequirements")}
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                {roleName(role)} {t("registration.profileSuffix")}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {t("registration.profileDescription")}
              </p>
            </div>
            {role === "JobSeeker" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {field("skills", "skills", "text", true, "", "skills")}
                {field(
                  "experienceYears",
                  "experienceYears",
                  "number",
                  false,
                  "",
                  "experienceYears"
                )}
                {field(
                  "educationQualifications",
                  "educationQualifications",
                  "text",
                  false,
                  "",
                  "educationQualifications"
                )}
                {field(
                  "preferredCategories",
                  "preferredCategories",
                  "text",
                  false,
                  "",
                  "preferredCategories"
                )}
                {field(
                  "preferredLocations",
                  "preferredLocations",
                  "text",
                  false,
                  "",
                  "preferredLocations"
                )}
                {field(
                  "expectedSalary",
                  "expectedSalary",
                  "number",
                  false,
                  "",
                  "expectedSalary"
                )}
              </div>
            )}
            {role === "Employer" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {field("companyName", "companyName", "text", true, "", "companyName")}
                {field("industry", "industry", "text", false, "", "industry")}
                {field("contactPhone", "contactPhone", "tel", false, "", "contactPhone")}
                {field("website", "website", "url", false, "", "website")}
                {field("businessRegNumber", "businessRegNumber", "text", false, "", "businessRegNumber")}
                {field(
                  "businessAddress",
                  "businessAddress",
                  "text",
                  false,
                  "sm:col-span-2",
                  "businessAddress"
                )}
                <label className="sm:col-span-2">
                  <span className={labelClass}>
                    {t("registration.fields.companyDescription")}{" "}
                    <em className="font-normal normal-case">
                      ({t("registration.optional")})
                    </em>
                  </span>
                  <textarea
                    rows={2}
                    className={areaClass}
                    value={form.companyDescription}
                    onChange={(event) =>
                      update("companyDescription", event.target.value)
                    }
                    placeholder={t(
                      "registration.placeholders.companyDescription"
                    )}
                  />
                </label>
              </div>
            )}
            {role === "Entrepreneur" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {field("businessName", "businessName", "text", false, "", "businessName")}
                {field("businessCategory", "businessCategory", "text", false, "", "businessCategory")}
                {field("businessStage", "businessStage", "text", false, "", "businessStage")}
                {field("fundingRequirement", "fundingRequirement", "number", false, "", "fundingRequirement")}
                <label className="sm:col-span-2">
                  <span className={labelClass}>
                    {t("registration.fields.businessIdea")}{" "}
                    <em className="font-normal normal-case">
                      ({t("registration.optional")})
                    </em>
                  </span>
                  <textarea
                    rows={2}
                    className={areaClass}
                    value={form.businessIdea}
                    onChange={(event) =>
                      update("businessIdea", event.target.value)
                    }
                    placeholder={t("registration.placeholders.businessIdea")}
                  />
                </label>
                <label className="sm:col-span-2">
                  <span className={labelClass}>
                    {t("registration.fields.skillsExperience")}{" "}
                    <em className="font-normal normal-case">
                      ({t("registration.optional")})
                    </em>
                  </span>
                  <textarea
                    rows={2}
                    className={areaClass}
                    value={form.skillsExperience}
                    onChange={(event) =>
                      update("skillsExperience", event.target.value)
                    }
                    placeholder={t(
                      "registration.placeholders.skillsExperience"
                    )}
                  />
                </label>
              </div>
            )}
            {role === "Funder" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <span className={labelClass}>
                    {t("registration.fields.accountType")} *
                  </span>
                  <select
                    className={inputClass}
                    value={form.accountType}
                    onChange={(event) =>
                      update("accountType", event.target.value)
                    }
                  >
                    <option value="INDIVIDUAL">
                      {t("registration.accountTypes.individual")}
                    </option>
                    <option value="ORGANIZATION">
                      {t("registration.accountTypes.organization")}
                    </option>
                  </select>
                </label>
                {field("organizationName", "organizationName", "text", false, "", "organizationName")}
                {field("organizationType", "organizationType", "text", false, "", "organizationType")}
                {field("fundingInterests", "fundingInterests", "text", false, "sm:col-span-2", "fundingInterests")}
                {field("focusSectors", "focusSectors", "text", false, "", "focusSectors")}
                {field("focusDistricts", "focusDistricts", "text", false, "", "focusDistricts")}
              </div>
            )}
            {role === "TrainingProvider" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {field("institutionName", "institutionName", "text", true, "", "institutionName")}
                {field("trainingCategories", "trainingCategories", "text", false, "", "trainingCategories")}
                {field("coursesOffered", "coursesOffered", "text", false, "", "coursesOffered")}
                {field("accreditation", "accreditation", "text", false, "", "accreditation")}
                {field("trainingLocation", "trainingLocation", "text", false, "", "trainingLocation")}
                {field("providerPhone", "contactPhone", "tel", false, "", "contactPhone")}
                {field("providerWebsite", "website", "url", false, "", "website")}
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <ShieldCheck size={24} />
            </span>
            <h2 className="mt-3 text-lg font-semibold text-slate-950">
              {t("registration.readyPrefix")} {roleName(role)}
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg text-sm leading-5 text-slate-600">
              {t("registration.confirmationDescription")}
            </p>
            <p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-slate-500">
              {t("registration.verificationNotice")}
            </p>
            <label className="mx-auto mt-4 flex max-w-xl items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-sm text-slate-700">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(event) => setTermsAccepted(event.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-primary-700"
              />
              <span>{t("registration.termsAgreement")}</span>
            </label>
          </div>
        )}

        <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-1">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setStep((current) => Math.max(1, current - 1));
            }}
            disabled={step === 1 || loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:invisible"
          >
            <ArrowLeft size={16} />
            {t("registration.back")}
          </button>
          {step < 4 ? (
            <button
              type="button"
              onClick={next}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-semibold text-white transition hover:bg-primary-800"
            >
              {t("registration.continue")}
              <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={loading || !termsAccepted}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary-700 px-5 text-sm font-semibold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? t("registration.creatingAccount")
                : t("registration.createAccount")}
              <Check size={16} />
            </button>
          )}
        </div>
      </form>

      <p className="mt-1 text-center text-sm text-slate-500">
        {t("registration.haveAccount")}{" "}
        <Link
          href="/login"
          className="font-semibold text-primary-800 hover:underline"
        >
          {t("registration.signIn")}
        </Link>
      </p>

      {registrationSucceeded && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-4 z-[60] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-lg"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Check size={18} strokeWidth={2.5} />
          </span>
          <span>{t("registration.success")}</span>
        </div>
      )}
    </div>
  );
}
