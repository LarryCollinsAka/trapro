"""
TRAPRO Chapter Four glossary import data.
Original thesis wording is preserved for editorial review.
"""

CONTRACT_RECORDS_1_7 = [
    {
        "french_term": "Cause",
        "grammatical_category": "Noun, feminine (n.f.)",
        "source_reference": "Book III, Title III, Article 1108.",
        "definition": "A legally acceptable reason why each side is agreeing to be bound.",
        "french_context": "Civil Code (Article 1108): Quatre conditions sont essentielles pour la validité d'une convention: Le consentement de la partie qui s'oblige; Sa capacité de contracter; Un objet certain qui forme la matière de l'engagement; Une cause licite dans l'obligation.",
        "english_context": "Civil Code: Four things are needed for an agreement to be valid: the consent of the party who binds itself; the latter’s ability to make contracts; a clear object forming the subject of the promise; a lawful cause for the contract.",
        "english_equivalent": "Cause",
        "synonyms": ["Lawful basis"],
        "domain": "Private Law - Contract",
    },
    {
        "french_term": "Objet (du contrat)",
        "grammatical_category": "Noun, masculine (n.m.)",
        "source_reference": "Book III, Title III, Article 1108.",
        "definition": "What the contract is actually about, the thing being sold, the service being performed, the property being leased. Article 1108 lists this as one of the things a contract needs to be valid.",
        "french_context": """Civil Code (Article 1108): Un objet certain qui forme la matière de l'engagement.
Court judgment: Le bailleur qui modifie unilatéralement l'objet du contrat de bail commercial et offre de conclure un nouveau contrat avec le preneur ne saurait, sans l'avoir fait, saisir la juridiction compétente aux fins de [résiliation].""",
        "english_context": """Civil Code: A clear object forming the subject matter of the promise.
Court judgment: A landlord who, on his own, changes the subject-matter of a commercial lease agreement and offers to sign a new contract with the tenant cannot then, without having done so, ask the court to [end the lease].""",
        "english_equivalent": "Object / Subject matter",
        "synonyms": ["Matière de l'engagement - Subject of the promise or agreement"],
        "domain": "Private Law - Contract",
    },
    {
        "french_term": "Clause Pénale",
        "grammatical_category": "Noun phrase, feminine (n.f.)",
        "source_reference": "Book III, Title III, Article 1226.",
        "definition": "A term the parties put in their own contract, in advance, saying what will happen, usually, what will be paid if one side does not perform its contract.",
        "french_context": "Civil Code (Article 1226): La clause pénale est celle par laquelle une personne, pour assurer l'exécution d'une convention, s'engage à quelque chose en cas d'inexécution.",
        "english_context": "Civil Code: A penal clause is one by which a person, to make sure an agreement is carried out, promises to do something if it is not respected.",
        "english_equivalent": "Penal clause, a liquidated-damages clause",
        "synonyms": ["Clause de dommages-intérêts forfaitaires - A pre-agreed damages clause"],
        "domain": "Private Law - Contract",
    },
    {
        "french_term": "Résolution (du contrat)",
        "grammatical_category": "Noun, feminine (n.f.)",
        "source_reference": "Book III, Title III, Article 1184.",
        "definition": "Cancelling a contract because one side did not perform it, and treating the contract as if it had never existed.",
        "french_context": "Civil Code (Article 1184), quoted by a Cameroonian court in a real lease case: la partie envers laquelle l'engagement n'a point été exécuté a le choix, ou de forcer l'autre à l'exécution de la convention lorsqu'elle est encore possible, ou d'en demander la résolution avec dommages intérêts.",
        "english_context": "The party to whom the promise was not carried out may choose either to force the other party to comply with the agreement, where this is still possible, or to ask for it to be cancelled, together with damages.",
        "english_equivalent": "Termination for non-performance.",
        "synonyms": ["Judicial rescission of the contract", "Annulment", "Cancelling"],
        "domain": "Private Law - Contract",
    },
    {
        "french_term": "Résiliation",
        "grammatical_category": "Noun, feminine (n.f.)",
        "source_reference": "High Court of Wouri; Tribunal de Grande Instance du Wouri, civil judgment No. 0002/CIV of 15 January 2013, Société Toy's Center SARL v A Ernest.",
        "definition": "Ending a contract only for the future, without cancelling what already happened in the past unlike résolution (above), which renders the contract null and void.",
        "french_context": "Court judgment: cette détermination du défendeur à rompre les relations contractuelles avant l'échéance convenue constitue, en droit civil des obligations, une résiliation abusive ... cette créance trouvant ses racines dans un bail écrit assorti d'une clause résolutoire.",
        "english_context": "The defendant's decision to terminate the contract before the agreed date amounts, in the civil law of contracts, to a wrongful termination ... such a claim being rooted in a written lease containing a termination clause.",
        "english_equivalent": "Termination.",
        "synonyms": ["Résiliation abusive - Wrongful termination"],
        "domain": "Private Law - Contract",
    },
    {
        "french_term": "Inexécution (du contrat)",
        "grammatical_category": "Noun, feminine (n.f.)",
        "source_reference": "Book III, Title III, Article 1147.",
        "definition": "Not carrying out what the contract promised. Article 1147 says a debtor who does not perform a contract, or performs it late, must pay damages, unless he can show the failure came from a cause outside his control.",
        "french_context": """Civil Code (Art. 1147): Le débiteur est condamné, s'il y a lieu, au payement de dommages et intérêts, soit à raison de l'inexécution de l'obligation, soit à raison du retard dans l'exécution, toutes les fois qu'il ne justifie pas que l'inexécution provient d'une cause étrangère qui ne peut lui être imputée.
Court judgment: Cette détermination du défendeur à rompre les relations contractuelles avant l'échéance convenue constitue, en droit civil des obligations, une résiliation abusive ou mieux l'inexécution de l'obligation.""",
        "english_context": """Civil Code: A debtor must, where this applies, pay damages, either because the contractual obligation was not carried out, or because it was carried out late, whenever the party cannot show that the failure came from an external cause, not its fault.
Court judgment: The defendant's decision to breach the contract before the agreed date amounts, in the civil law of contracts, to a wrongful termination or, put more accurately, a breach of contract.""",
        "english_equivalent": "Breach of contract",
        "synonyms": ["Rupture (du contrat) – breach of contract"],
        "domain": "Private Law - Contract",
    },
    {
        "french_term": "Mise en demeure",
        "grammatical_category": "Noun phrase, feminine (n.f.)",
        "source_reference": "Book III, Title III, Article 1139; court judgments (lease dispute and service-contract dispute).",
        "definition": "A formal, written warning a creditor sends to a debtor who has not yet performed or respected an agreement, officially telling the debtor that performance is now required.",
        "french_context": """Civil Code (Article 1139): Le débiteur est constitué en demeure, soit par une sommation ou par autre acte équivalent, soit par l'effet de la convention.
Court judgment (lease dispute): renouvelés plus de deux mois après une mise en demeure du bailleur.
Court judgment (service-contract dispute): Me TCHAMBOU KEOU Jean Bernard, Avocat à Yaoundé, a reçu la mise en demeure le 31 octobre 2008.""",
        "english_context": """Civil Code: A debtor is given a notice either through a formal demand or another alternative act, or by the effect of the agreement itself.
Judgment 1: renewed more than two months after a formal notice from the lessor.
Judgment 2: Me TCHAMBOU KEOU Jean Bernard, a lawyer in Yaounde, received the formal notice on 31 October 2008.""",
        "english_equivalent": "Formal notice",
        "synonyms": [],
        "domain": "Private Law - Contract",
    },
]
