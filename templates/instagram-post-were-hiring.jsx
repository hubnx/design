<Frame name="We're hiring" w={1080} h={1080} flex="col" p={64} gap={32} bg="#0B1F4B">
  <Frame name="Top bar" w="fill" h="hug" flex="row" justify="between" items="center">
    <Frame name="Badge" w="hug" h="hug" px={24} py={10} rounded={999} bg="#A3E635">
      <Text name="Badge text" size={24} font="Titillium Web" weight={700} color="#0B1F4B">WE'RE HIRING</Text>
    </Frame>
    <Text name="Company?" size={26} font="Titillium Web" weight={600} color="#C7D8F8">Clearwater Tools</Text>
  </Frame>
  <Frame name="Intro" w="fill" h="hug" flex="col" gap={12}>
    <Text name="Role" w="fill" size={78} font="Poppins" weight={800} lineHeight="100%" color="#FFFFFF">Product Designer</Text>
    <Text name="Summary?" w="fill" size={30} font="Titillium Web" weight={400} color="#C7D8F8">Join a 9-person team building calm software for small shops.</Text>
  </Frame>
  <Frame name="Details ⇄" w="fill" h="fill" flex="row" gap={28}>
    <Frame name="Key facts" w="fill" h="fill" flex="col" p={30} gap={22} rounded={24} bg="#142E6B" stroke="#2B4B96" strokeWidth={2} justify="center">
      <Frame name="Location" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Location label?" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#A3E635">LOCATION</Text>
        <Text name="Location value" w="fill" size={28} font="Poppins" weight={600} color="#FFFFFF">Bristol or UK remote</Text>
      </Frame>
      <Frame name="Salary" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Salary label?" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#A3E635">SALARY</Text>
        <Text name="Salary value" w="fill" size={28} font="Poppins" weight={600} color="#FFFFFF">£58,000 – £68,000</Text>
      </Frame>
      <Frame name="Schedule?" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Schedule label" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#A3E635">SCHEDULE</Text>
        <Text name="Schedule value" w="fill" size={28} font="Poppins" weight={600} color="#FFFFFF">Full-time · 4-day week</Text>
      </Frame>
    </Frame>
    <Rectangle name="Team photo?" w="fill" h="fill" rounded={24} bg={linearGradient([['#33549E', 0], ['#4A80B8', 0.55], ['#7BB3B0', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
  </Frame>
  <Frame name="Apply bar" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={22} rounded={18} bg="#FFFFFF">
    <Text name="Apply URL" size={26} font="Poppins" weight={700} color="#0B1F4B">clearwatertools.example/jobs</Text>
    <Text name="Deadline?" size={24} font="Titillium Web" weight={600} color="#1E3A8A">Closes 28 June</Text>
  </Frame>
</Frame>
