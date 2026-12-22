<Frame name="Community poll" w={1080} h={1080} flex="col" px={44} py={36} gap={24} bg="#FFD7E5">
  <Frame name="Ballot ⇄" w="fill" h="fill" flex="col" gap={42}>
    <Frame name="Prompt" w="fill" h="hug" flex="col" justify="center" gap={20}>
      <Text name="Shop" w="fill" textAlign="center" size={34} font="Inter" weight={800} letterSpacing="10%" color="#892653">MOLLY’S ICE HOUSE</Text>
      <Text name="Question" w="fill" textAlign="center" size={90} font="Poppins" weight={800} lineHeight="106%" letterSpacing="-4%" color="#461534">Which sorbet should we make next?</Text>
    </Frame>
    <Frame name="Choices" w="fill" h="fill" flex="row" gap={28}>
      <Frame name="Cherry" w="fill" h="fill" flex="col" justify="center" items="center" gap={20} rounded={96} bg="#FF96AC">
        <Vector name="Cherries?" w={200} h={185} bg="#701336" d="M41 121Q64 86 76 21Q78 7 92 10Q126 17 157 113L147 116Q122 42 89 25Q79 85 50 127Z M86 13Q136 -17 172 31Q125 49 86 13Z M45 85A45 45 0 1 1 45 176A45 45 0 1 1 45 85Z M155 94A45 45 0 1 1 155 185A45 45 0 1 1 155 94Z" />
        <Text name="Choice A" w="fill" textAlign="center" size={58} font="Poppins" weight={700} letterSpacing="-4%" color="#461534">A · Cherry</Text>
      </Frame>
      <Frame name="Lemon" w="fill" h="fill" flex="col" justify="center" items="center" gap={20} rounded={96} bg="#FFE772">
        <Vector name="Lemon wedge?" w={200} h={185} bg="#78410D" fillRule="evenodd" d="M0 61H200A100 100 0 0 1 0 61Z M14 71L81 71L37 118Q18 102 14 71Z M45 128L94 79V146Q68 145 45 128Z M106 79L155 128Q132 145 106 146Z M119 71H186Q182 103 163 118Z M94 0H106V38H94Z M39 16L49 9L68 40L58 47Z M151 9L161 16L142 47L132 40Z" />
        <Text name="Choice B" w="fill" textAlign="center" size={58} font="Poppins" weight={700} letterSpacing="-4%" color="#461534">B · Lemon</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Vote" w="fill" h="hug" flex="col" justify="center" gap={8}>
    <Text name="Reply" w="fill" textAlign="center" size={48} font="Poppins" weight={700} letterSpacing="-3%" color="#461534">Comment A or B to vote</Text>
    <Text name="Deadline" w="fill" textAlign="center" size={32} font="Inter" weight={500} color="#892653">Voting closes 10 June at 6 pm BST</Text>
  </Frame>
</Frame>
