
This documentation file was generated on 2022-05-13 by Seyed Morteza Ahmadian

GENERAL INFORMATION
-------------------

1. Title of Dataset: Replication data for Fast Quantum Key Distribution


2. Authorship: 

	Name: Seyed Morteza Ahmadian
	Institution: UPC
	Email: seyed.morteza.ahmadian@upc.edu
	ORCID: 0000-0002-1251-6288

	Name: Marc Ruiz Ramírez
	Institution: UPC
	Email: marc.ruiz-ramirez@upc.edu
	ORCID: 0000-0001-6429-6347

        Name: Mehmet Berkay On
	Institution: UCDavis
	Email: mbon@ucdavis.edu
	ORCID: 0000-0002-7931-6192

        Name: Sandeep Kumar Singh
	Institution: UCDavis
	Email: sansingh@ucdavis.edu
	ORCID: 0000-0002-8734-9832

        Name: Jaume Comellas Colome
	Institution: UPC
	Email: jaume.comellas@upc.edu
	ORCID: 0000-0002-9129-0562

        Name: Roberto Proietti
	Institution: UCDavis
	Email: rproietti@ucdavis.edu
	ORCID: 0000-0001-6378-7005

        Name: S. J. Ben Yoo
	Institution: UCDavis
	Email: sbyoo@ucdavis.edu
	ORCID: 0000-0002-7420-1871

	Name: Luis Velasco Esteban
	Institution: UPC
	Email: luis.velasco@upc.edu
	ORCID: 0000-0002-7345-296X
	
	

DESCRIPTION
-----------

1. Dataset language: English

2. Abstract: The dataset contains experimental measurements (photon counts) of a polarization-based quantum channel equipped with different configurations. This dataset has been generated within the framework of the project "Experimental Assesment of Fast Quantum Key Distribution", a project funded by the NGIatlantic.eu 3rd Open Call, which aims at deploying the EU-US Experimental Quantum Communication Laboratory (EQC Lab) with participation of Universitat Politecnica de Catalunya (UPC, as EU partner) and University of California Davis (UCDavis, as US partner).

3. Keywords: Quantum Optics, Quantum Key Distribution, Photon Count Measurements

4. Date of data collection (single date or date range): 2022-03-28 - 2022-04-05

5. Date of dataset publication: 2022-05-20

6. Funding sources: 

	Funding agency: EC
	Project number: NGIatlantic.eu 3th open call (03-275)
	
	Funding agency: MICINN IBON
	Project number: PID2020-114135RB-I00

        Funding agency: U.S. NSF ICE-T 
	Project number: Award Number 1836921

        Funding agency: U.S. Department of Energy
	Project number: Award Number DE-SC-0022336
	
	Funding agency: ICREA
	Project number: N/A


ACCESS INFORMATION
------------------

1. Creative Commons License of the dataset:CC-BY

2. Dataset DOI: doi:10.34810/data190

3. Related publications:

	M. Ahmadian, M. Ruiz, J. Comellas and L. Velasco, "Cost-Effective ML-Powered Polarization-Encoded Quantum Key Distribution," in Journal of Lightwave Technology (early access), doi: 10.1109/JLT.2022.3157527.

VERSIONING AND PROVENANCE
-------------------------

1. Last modification date: 2022-05-20

2. Was data derived from another source?: No


METHODOLOGICAL INFORMATION
--------------------------


1. Description of methods used for collection-generation of data: 

The experimental results are produced by taking measurements from single photon detectors (SPDs) installed in the testbed. Different configurations of optical components that should be installed in a real polarization-encoded Quantum Key Distribution protocol has been set up, and for each, enough measurements has been taken to verify the performance of each component and their non-ideal behaviors. Photon counts are taken each 0.1 second and for each output file corresponding testbed configuration has been provided in the description file.

2. Methods for processing the data: File overview section details how to interpret such raw data.

3. Instrument- or software- specific information needed to interpret the data: No specific software is required to interpret the data.

4. Environmental or experimental conditions: All optical components involved in the experiments were capable of required functionality and well-calibrated (see description file for detailed experimental conditions). 

5. Quality-assurance procedures performed on the data: Experimental measurements are taken with a perfectly-calibrated Single Photon Detector that recieves photons emitted by an attenuated C-band distributed feedback laser. The operating wavelength of the laser was 1551.74nm and the minimum power output of the laser unit was -10dBm. To reach a range of 2500 photons per 0.1 second, one fixed attenuator with 40 dB attenuation were placed. At 1550 nm, 1 mW (0 dBm) power approximately corresponds to 10^16 photons per second. To flexibly tune the photon rate, a variable optical attenuator (VOA) was used. The operational attenuation range of the VOA was 0 to 60 dB. The insertion loss of the VOA unit was recorded as 4 dB experimentally. The final attenuation level of the VOA was set 46dB.



FILE OVERVIEW
--------------

1. Explain the file naming convention, if applicable:

This data repositori contains two main files:

	* description.pdf: a document that describe the details of the experimental environment used to obtain the measurements. Moreover, presents the different experimental configurations and details the structure of the data and how to read the different data files.

	* data.zip: contain the data files described in the description document. This files compresses a number of txt files containing headers and tabular data. The naming convention of the txt files in data.zip depends on the experimental configuration detailed in description.pdf file.


2. File List:
[Repeat the structure for every file. Include directory/folders structure, if applicable.]

	Filename: description.pdf
	Short description: Extended description file including experimental environment description, experimental configurations, and detailed data structure. 
	
	Filename: data.zip
	Short description: Photon count measurements obtained with the different experimental configurations detailed in description file.

3. Relationship between files: each file correspond to one specific scenario of the dataset


4. File format: txt.



TABULAR DATA-SPECIFIC INFORMATION
---------------------------------

[NOTE: The following description applies to all the txt files for all scenario]
[NOTE: Tabular data size is different depending on the scenario]

1. File name: *.txt

2. Number of rows and columns:

	For all output files: (measurement time in second * 10) rows x 2 columns
 * measurement time is not an important parameter and depends on how much time the experimenter continues the experiment. Except EPC verification in which the voltage scan of three channels should be completed in.
    
3. Specialized formats or abbreviations used:

Module1 and Module2 columns present photon counts in Single Photon Detector 1 and Single Photon Detector 2, respectively.
Every row is the counted photons in the last 0.1 seconds.
